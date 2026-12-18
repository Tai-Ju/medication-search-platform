"""檢查並下載健保署「中藥用藥品項表」（單方、複方 xlsx）。

來源頁：https://www.nhi.gov.tw/ch/cp-14300-03585-2467-1.html
健保署不定期更新（檔名標「115.12.01更新」這類日期）。頁面上的日期比 合併\\中藥 裡最新的檔案新時，才下載。

  python update_tcm.py           檢查，有新版才下載
  python update_tcm.py --force   不管日期，重新下載
  python update_tcm.py --check   只檢查，不下載

下載到 合併\\中藥\\單方(115.12.01更新).xlsx、複方(…).xlsx。舊檔不刪，平台取日期最新的一份。
用藥查詢平台每分鐘看一次這個資料夾，有新檔就自動匯入（Medication_DB.tcm_item）。
紀錄寫在 合併\\中藥\\update_state.json。

健保署網站拒絕程式下載時（HTTP 403 等），只顯示訊息、不重試，請改用瀏覽器手動下載放進 合併\\中藥。
"""
import argparse
import json
import re
import sys
import urllib.error
from datetime import datetime
from pathlib import Path

from update_sources import USER_AGENT, open_url  # 和字典其他資料來源同一套連線設定

HERE = Path(__file__).resolve().parent
TCM_DIR = HERE.parent / "中藥"
PAGE = "https://www.nhi.gov.tw/ch/cp-14300-03585-2467-1.html"
BASE = "https://www.nhi.gov.tw"
STATE = TCM_DIR / "update_state.json"
KINDS = ["單方", "複方"]
LINK = re.compile(r"(單方|複方)\s*[（(]\s*(\d{2,3})\.(\d{1,2})\.(\d{1,2})\s*更新\s*[)）](.*?)href=\"([^\"]+?\.xlsx)\"", re.S)
LOCAL = re.compile(r"(單方|複方).*?(\d{2,3})\.(\d{1,2})\.(\d{1,2})\s*更新")


def roc_key(y, m, d):
    return f"{int(y):03d}.{int(m):02d}.{int(d):02d}"


def now():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def local_versions():
    found = {}
    for f in TCM_DIR.glob("*.xlsx"):
        if f.name.startswith("~$"):
            continue
        m = LOCAL.search(f.name)
        if m:
            key = roc_key(*m.groups()[1:])
            if key > found.get(m[1], ""):
                found[m[1]] = key
    return found


def site_versions():
    with open_url(PAGE, 30) as resp:
        html = resp.read().decode("utf-8", errors="replace")
    result = {}
    for m in LINK.finditer(html):
        kind = m[1]
        if kind in result:
            continue
        href = m[6]
        url = href if href.startswith("http") else BASE + (href if href.startswith("/") else "/ch/" + href)
        result[kind] = {"version": roc_key(m[2], m[3], m[4]), "url": url}
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    TCM_DIR.mkdir(parents=True, exist_ok=True)
    state = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    local = local_versions()
    print(f"中藥用藥品項表：本機 單方 {local.get('單方', '沒有')}、複方 {local.get('複方', '沒有')}")
    try:
        site = site_versions()
    except urllib.error.HTTPError as exc:
        print(f"健保署網站回應 HTTP {exc.code}，不接受程式下載。請用瀏覽器到 {PAGE} 下載，放進 {TCM_DIR}")
        state.update({"last_check": now(), "last_error": f"HTTP {exc.code}"})
        STATE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
        return 2
    except Exception as exc:  # noqa: BLE001
        print(f"連不到健保署（{exc}）。沿用本機檔案。")
        return 1
    if not site:
        print("頁面上找不到單方／複方 xlsx 連結，健保署可能改版了。沿用本機檔案。")
        return 1

    downloaded = []
    for kind in KINDS:
        info = site.get(kind)
        if not info:
            print(f"  {kind}：頁面上沒有連結")
            continue
        newer = info["version"] > local.get(kind, "")
        print(f"  {kind}：健保署 {info['version']}更新" + ("（較新）" if newer else "（本機已是最新）"))
        if args.check or not (newer or args.force):
            continue
        target = TCM_DIR / f"{kind}({info['version'].lstrip('0')}更新).xlsx"
        try:
            with open_url(info["url"], 120) as resp:
                data = resp.read()
        except urllib.error.HTTPError as exc:
            print(f"  {kind} 下載被拒（HTTP {exc.code}）。請手動下載：{PAGE}")
            continue
        if not data.startswith(b"PK"):
            print(f"  {kind} 下載內容不是 xlsx，略過。")
            continue
        target.write_bytes(data)
        downloaded.append(target.name)
        print(f"  已下載：{target.name}（{len(data) // 1024} KB）")

    state.update({"last_check": now(), "site": site, "downloaded": downloaded, "last_error": ""})
    STATE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    print("完成。" + ("平台約 1 分鐘內會自動匯入。" if downloaded else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
