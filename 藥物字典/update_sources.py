"""檢查並更新藥品資料來源：FDA 36、39、41、42、43 與健保用藥檔。

search_medication.py 啟動時會呼叫 check_on_start()。兩類來源的判斷方式不同：

  FDA 36、39、41、42、43（ZIP；36、41、43 合計約 13 MB、數秒）：
    - 每天第一次執行時直接下載。顯示 ZIP 內 CSV 的檔案時間（資料表時間）。
    - 不看網站更新時間。網站時間常落後資料表，例：2026-11 的 36 網站時間 11-10，資料表 11-24。
    - 網址不提供 Last-Modified，也不支援部分下載，所以不下載就無法得知資料表時間。

  健保用藥（約 97 MB，沒有資料表時間）：
    - 讀取網站的詮釋資料更新時間。比上次記錄的新、距上次檢查超過 7 天、或從未檢查時才下載。

  共同：
  1. 下載後比對內容（SHA-256）。內容不同才換檔。舊檔備份到 gov_rawdata/_previous/。
  2. 36、39、41、42 或健保檔有更新時，重跑 build_medication_dictionary.py。
  3. 有下載時，同時下載 FDA 許可證字別代碼表，存成 gov_rawdata/fda_lic_type.csv。有變動時列出新增、刪除、變更的代碼。
     再比對 build 由資料歸納的字別對照（medication_build_report.json）是否都在官方表內、名稱一致。
  4. --update：全部來源立即下載比對。--no-update：都不下載。

單獨執行：
  python update_sources.py            # 依上述規則檢查
  python update_sources.py --force    # 立即下載比對

WHO ATC：啟動時比較 WHO 網站的 Last updated 與本機 who_atc/ 的檔案。有新版時只提醒，
不自動爬取（約需 30–50 分鐘）。請另外執行 python who_atc_scraper.py。
"""
import argparse
import csv
import hashlib
import json
import shutil
import ssl
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / "gov_rawdata"
BUILD_SCRIPT = HERE / "build_medication_dictionary.py"
STATE_NAME = "update_state.json"
BACKUP_NAME = "_previous"
UPDATE_INTERVAL = timedelta(days=7)
META_TIMEOUT = 20
DOWNLOAD_TIMEOUT = 300
USER_AGENT = "medication-dictionary-updater/1.0"
TIME_FORMAT = "%Y-%m-%d %H:%M:%S"

# Python 3.13 起預設啟用 VERIFY_X509_STRICT。健保署憑證缺少 Subject Key Identifier，嚴格模式會拒絕。
# 這裡只關閉嚴格模式，仍然驗證憑證鏈與主機名稱。
SSL_CONTEXT = ssl.create_default_context()
SSL_CONTEXT.verify_flags &= ~getattr(ssl, "VERIFY_X509_STRICT", 0)

# FDA 許可證字別代碼表（例：01 = 衛署藥製）。只有這一支 GET，不是 licSearch 逐證查詢。
# 回應沒有更新時間，所以每次更新時下載並比對內容。
LIC_TYPE_URL = "https://lmspiq.fda.gov.tw/api/public/codes/search/full/codeKind/Lic.Type"
LIC_TYPE_FILE = "fda_lic_type.csv"
LIC_TYPE_COLUMNS = ["字別代碼", "字別名稱", "extendCol1", "extendCol2", "extendCol3", "extendCol4"]
BUILD_REPORT = HERE / "medication_build_report.json"
# build_medication_dictionary.py 的輸出。任一個不存在時，就算來源沒有變更也要重建。
BUILD_OUTPUTS = [HERE / "medication_dictionary.csv", HERE / "medication_license_atc.csv", BUILD_REPORT]

DATA_GOV_API = "https://data.gov.tw/api/v2/rest/dataset/{}"
NHI_META_API = "https://info.nhi.gov.tw/api/iode0010/v1/rest/dataset/{}"


@dataclass(frozen=True)
class Source:
    file_name: str
    label: str
    url: str
    page: str  # 資料集頁面（給人看）
    meta_url: str  # 詮釋資料 API
    is_zip: bool
    needs_rebuild: bool  # 更新後要重跑 build_medication_dictionary.py
    daily: bool  # True：每天第一次執行時直接下載（看資料表時間）；False：看網站更新時間＋7 天規則


SOURCES = [
    Source("36_2.csv", "FDA 許可證（36）", "https://data.fda.gov.tw/data/opendata/export/36/csv",
           "https://data.gov.tw/dataset/9122", DATA_GOV_API.format(9122), True, True, True),
    Source("41_2.csv", "FDA ATC（41）", "https://data.fda.gov.tw/data/opendata/export/41/csv",
           "https://data.gov.tw/dataset/9119", DATA_GOV_API.format(9119), True, True, True),
    Source("43_2.csv", "FDA 詳細處方成分（43）", "https://data.fda.gov.tw/data/opendata/export/43/csv",
           "https://data.gov.tw/dataset/9121", DATA_GOV_API.format(9121), True, False, True),
    Source("39_2.csv", "FDA 仿單或外盒（39）", "https://data.fda.gov.tw/data/opendata/export/39/csv",
           "https://data.gov.tw/dataset/9117", DATA_GOV_API.format(9117), True, True, True),
    Source("42_2.csv", "FDA 藥品外觀（42）", "https://data.fda.gov.tw/data/opendata/export/42/csv",
           "https://data.gov.tw/dataset/9120", DATA_GOV_API.format(9120), True, True, True),
    Source("A21030000I-E41001-001.csv", "健保用藥",
           "https://info.nhi.gov.tw/api/iode0000s01/Dataset?rId=A21030000I-E41001-001",
           "", NHI_META_API.format("A21030000I-E41001"), False, True, False),
]
DAILY_SOURCES = [s for s in SOURCES if s.daily]
SITE_TIME_SOURCES = [s for s in SOURCES if not s.daily]


# ---------- 狀態檔 ----------

def load_state(raw_dir):
    path = raw_dir / STATE_NAME
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return {"last_check": None, "sources": {}}


def save_state(raw_dir, state):
    (raw_dir / STATE_NAME).write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")


def now_text():
    return datetime.now().strftime(TIME_FORMAT)


# ---------- 網路 ----------

def open_url(url, timeout):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    return urllib.request.urlopen(request, timeout=timeout, context=SSL_CONTEXT)


def site_modified(source):
    """讀取網站的詮釋資料更新時間，轉成 YYYY-MM-DD HH:MM:SS。失敗時丟出例外。"""
    with open_url(source.meta_url, META_TIMEOUT) as response:
        data = json.load(response)
    if "data.gov.tw" in source.meta_url:
        value = data["result"]["modifiedDate"]  # 2026-11-05 10:26:41
    else:
        value = data["modified"]  # 健保：2026-06-28T07:01:52
    return value.replace("T", " ")[:19]


def download(source, work_dir):
    """下載到 work_dir。回傳 (CSV 路徑, 版本說明)。FDA 的 ZIP 會解開，版本取 ZIP 內檔案的時間。"""
    target = work_dir / (source.file_name + (".zip" if source.is_zip else ""))
    with open_url(source.url, DOWNLOAD_TIMEOUT) as response, open(target, "wb") as out:
        shutil.copyfileobj(response, out, length=1 << 20)
    if not source.is_zip:
        return target, ""
    with zipfile.ZipFile(target) as archive:
        members = [m for m in archive.infolist() if not m.is_dir()]
        if len(members) != 1:
            raise ValueError(f"ZIP 應只有 1 個檔案，實際有 {len(members)} 個")
        member = members[0]
        archive.extract(member, work_dir)
    return work_dir / member.filename, datetime(*member.date_time).strftime(TIME_FORMAT)


def sha256(path):
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


# ---------- FDA 許可證字別代碼表 ----------

def read_lic_type(path):
    """{字別代碼: 一列}。檔案不存在時回傳 {}。"""
    if not path.exists():
        return {}
    with open(path, encoding="utf-8-sig", newline="") as f:
        return {row["字別代碼"]: row for row in csv.DictReader(f)}


def update_lic_type(raw_dir, state):
    """下載字別代碼表，依代碼排序後存成 CSV。內容不同才換檔，並列出差異。回傳 True 表示成功。"""
    print("  下載 FDA 許可證字別代碼表…", end="", flush=True)
    try:
        with open_url(LIC_TYPE_URL, META_TIMEOUT) as response:
            data = json.load(response)["data"]
    except Exception as exc:  # noqa: BLE001
        print(f" 失敗：{exc}")
        return False
    rows = sorted(
        ({"字別代碼": r["value"], "字別名稱": r["text"],
          **{c: r.get(c) or "" for c in LIC_TYPE_COLUMNS[2:]}} for r in data),
        key=lambda r: r["字別代碼"],
    )
    path = raw_dir / LIC_TYPE_FILE
    old = read_lic_type(path)
    new = {r["字別代碼"]: r for r in rows}
    record = state["sources"].setdefault(LIC_TYPE_FILE, {})
    record["checked_at"] = now_text()
    if old == new:
        print(f" 沒有變更（{len(new)} 個字別）")
        return True

    added = sorted(set(new) - set(old))
    removed = sorted(set(old) - set(new))
    changed = sorted(c for c in set(old) & set(new) if old[c] != new[c])
    if old:
        (raw_dir / BACKUP_NAME).mkdir(exist_ok=True)
        shutil.copy2(path, raw_dir / BACKUP_NAME / LIC_TYPE_FILE)
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=LIC_TYPE_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)
    record["updated_at"] = now_text()
    print(f" 已更新（{len(new)} 個字別）" if old else f" 已建立（{len(new)} 個字別）")
    for label, codes, table in (("新增", added, new), ("刪除", removed, old), ("變更", changed, new)):
        if old and codes:
            print(f"    {label}：" + "、".join(f"{c} {table[c]['字別名稱']}" for c in codes))
    return True


def verify_prefix_map(raw_dir):
    """比對 build 由資料歸納的字別對照（medication_build_report.json）與 FDA 官方代碼表。只顯示，不修改。"""
    table = read_lic_type(raw_dir / LIC_TYPE_FILE)
    if not table or not BUILD_REPORT.exists():
        return
    prefix_map = json.loads(BUILD_REPORT.read_text(encoding="utf-8")).get("lic_id_prefix_map", {})
    problems = []
    for word, code in sorted(prefix_map.items(), key=lambda item: item[1]):
        official = table.get(code)
        if official is None:
            problems.append(f"{code}（{word}）不在官方代碼表")
        elif official["字別名稱"] + "字" != word:
            problems.append(f"{code}：資料是「{word}」，官方是「{official['字別名稱']}」")
    if problems:
        print("  字別對照與 FDA 官方代碼表不一致：")
        for problem in problems:
            print(f"    {problem}")
    else:
        print(f"  字別對照：{len(prefix_map)} 個字別與 FDA 官方代碼表一致")


# ---------- 更新 ----------

def update_all(raw_dir=RAW, run_build=True, site_times=None, sources=None):
    """下載來源並比對。sources：要下載的來源，預設全部。site_times：{檔名: 網站更新時間}，存進狀態檔。

    狀態檔：daily 來源全部成功時記錄 daily_check；網站時間來源全部成功時記錄 last_check（7 天規則用）。
    回傳 True 表示全部成功。
    """
    site_times = site_times or {}
    sources = SOURCES if sources is None else sources
    raw_dir.mkdir(parents=True, exist_ok=True)  # 從 GitLab 全新取得時沒有 gov_rawdata/
    state = load_state(raw_dir)
    backup_dir = raw_dir / BACKUP_NAME
    rebuild, all_ok, failed = False, True, set()
    with tempfile.TemporaryDirectory() as tmp:
        for source in sources:
            print(f"  下載 {source.label}…", end="", flush=True)
            try:
                new_file, zip_time = download(source, Path(tmp))
            except Exception as exc:  # noqa: BLE001 - 單一來源失敗不影響其他來源
                print(f" 失敗：{exc}")
                all_ok = False
                failed.add(source.file_name)
                continue
            record = state["sources"].setdefault(source.file_name, {})
            record["checked_at"] = now_text()
            if site_times.get(source.file_name):
                record["site_modified"] = site_times[source.file_name]
            if zip_time:
                record["zip_time"] = zip_time
            local = raw_dir / source.file_name
            new_hash = sha256(new_file)
            table_time = f"（資料表時間 {zip_time}）" if zip_time else ""
            if local.exists() and sha256(local) == new_hash:
                record["sha256"] = new_hash
                print(f" 沒有變更{table_time}")
                continue
            if local.exists():
                backup_dir.mkdir(exist_ok=True)
                shutil.copy2(local, backup_dir / source.file_name)
            shutil.move(str(new_file), local)
            record.update(sha256=new_hash, updated_at=now_text())
            print(f" 已更新{table_time}")
            rebuild = rebuild or source.needs_rebuild
    all_ok = update_lic_type(raw_dir, state) and all_ok
    names = {s.file_name for s in sources}
    if any(s.file_name in names for s in DAILY_SOURCES) and not failed & {s.file_name for s in DAILY_SOURCES}:
        state["daily_check"] = now_text()
    if all(s.file_name in names for s in SITE_TIME_SOURCES) and not failed & {s.file_name for s in SITE_TIME_SOURCES}:
        state["last_check"] = now_text()
    save_state(raw_dir, state)

    if rebuild and run_build:
        run_build_script("資料有更新")
    verify_prefix_map(raw_dir)
    return all_ok


def run_build_script(reason):
    print(f"  {reason}。執行 build_medication_dictionary.py…")
    result = subprocess.run([sys.executable, str(BUILD_SCRIPT)], cwd=HERE)
    if result.returncode != 0:
        print("  build_medication_dictionary.py 失敗。查詢會使用舊的字典表（若有）。")


def ensure_build_outputs(raw_dir, run_build):
    """字典表任一輸出檔不存在、且原始檔齊全時，重建。例：從 GitLab 取得後只刪了字典表。"""
    missing = [p.name for p in BUILD_OUTPUTS if not p.exists()]
    sources_ready = all((raw_dir / s.file_name).exists() for s in SOURCES if s.needs_rebuild)
    if missing and sources_ready and run_build:
        run_build_script(f"找不到 {'、'.join(missing)}")


def check_who_atc():
    """比較 WHO 網站的 Last updated 與本機檔案。有新版時只提醒，不自動爬取（約需 30–50 分鐘）。"""
    import who_atc_scraper  # 延後匯入：who_atc_scraper 也匯入本模組

    mine = who_atc_scraper.local_date()
    try:
        online = who_atc_scraper.online_date()
    except Exception as exc:  # noqa: BLE001
        print(f"  WHO ATC：無法讀取網站更新日（{exc}）；本機 {mine or '沒有檔案'}")
        return
    if mine and online <= mine:
        print(f"  WHO ATC：網站更新日 {online}，本機 {mine}，已是最新")
    else:
        print(f"  WHO ATC：網站更新日 {online}，本機 {mine or '沒有檔案'}。"
              "請執行 python who_atc_scraper.py 更新（約 30–50 分鐘）")


def check_on_start(force=False, skip=False, raw_dir=RAW, run_build=True):
    """search_medication.py 啟動時呼叫。連線或下載失敗時只顯示警告，繼續使用本機資料。

    最後確認字典表存在。不存在且原始檔齊全時，重建（--no-update 也會執行，因為不需連網）。
    """
    check_and_update(force, skip, raw_dir, run_build)
    ensure_build_outputs(raw_dir, run_build)


def check_and_update(force, skip, raw_dir, run_build):
    state = load_state(raw_dir)
    last, daily = state.get("last_check"), state.get("daily_check")
    print(f"資料來源檢查（FDA 上次下載：{daily or '從未'}；健保上次檢查：{last or '從未'}）")

    # FDA：顯示本機資料表時間（ZIP 內 CSV 的檔案時間）。今天還沒下載過就下載。
    today = datetime.now().strftime("%Y-%m-%d")
    for source in DAILY_SOURCES:
        record = state["sources"].get(source.file_name, {})
        local = "" if (raw_dir / source.file_name).exists() else "；本機沒有檔案"
        print(f"  {source.label}：本機資料表時間 {record.get('zip_time') or '未記錄'}{local}")
    daily_due = not daily or not daily.startswith(today)

    # 健保：比較網站更新時間。
    site_times, newer = {}, []
    for source in SITE_TIME_SOURCES:
        record = state["sources"].get(source.file_name, {})
        stored = record.get("site_modified", "")
        local = "" if (raw_dir / source.file_name).exists() else "；本機沒有檔案"
        try:
            site = site_modified(source)
        except Exception as exc:  # noqa: BLE001
            print(f"  {source.label}：無法讀取網站更新時間（{exc}）{local}")
            continue
        site_times[source.file_name] = site
        if stored and site <= stored:
            status = "已是最新"
        else:
            status = "網站有較新的資料" if stored else "本機版本未記錄"
            newer.append(source.label)
        print(f"  {source.label}：網站更新時間 {site}，本機記錄 {stored or '無'}，{status}{local}")

    check_who_atc()

    if skip:
        print("  已略過更新（--no-update）。")
        return
    overdue = last is None or datetime.now() - datetime.strptime(last, TIME_FORMAT) > UPDATE_INTERVAL
    targets, reasons = [], []
    if force:
        targets, reasons = list(SOURCES), ["指定 --update"]
    else:
        if daily_due:
            targets += DAILY_SOURCES
            reasons.append("FDA 今天第一次檢查")
        if newer or overdue:
            targets += SITE_TIME_SOURCES
            reasons.append(f"{'、'.join(newer)} 網站有較新的資料或版本未記錄" if newer else "健保距上次檢查超過 7 天")
    if not targets:
        next_check = datetime.strptime(last, TIME_FORMAT) + UPDATE_INTERVAL
        print(f"  不更新。FDA 今天已下載；健保下次定期檢查：{next_check:%Y-%m-%d} 之後。")
        return
    print(f"  {'；'.join(reasons)}。開始下載比對。")
    if not update_all(raw_dir, run_build=run_build, site_times=site_times, sources=targets):
        print("  部分來源沒有更新成功。下次啟動會再試。")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--force", action="store_true", help="立即下載比對")
    args = parser.parse_args()
    check_on_start(force=args.force)


if __name__ == "__main__":
    main()
