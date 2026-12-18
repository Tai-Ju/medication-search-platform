"""依成分或 ATC 代碼查詢台灣健保藥品，匯出 Excel（每個關鍵字一張工作表）。

執行：
  python search_medication.py 關鍵字檔.txt                 # 匯入後會詢問案件編號
  python search_medication.py 關鍵字檔.xlsx --case CKD001  # 直接指定案件編號
  python search_medication.py 關鍵字檔.csv --out D:\\結果   # 指定輸出資料夾（預設：關鍵字檔所在資料夾）
  python search_medication.py 關鍵字檔.txt --update        # 立即更新資料來源
  python search_medication.py 關鍵字檔.txt --no-update     # 不更新資料來源

啟動時會連線測試資料來源。距上次成功檢查超過 7 天時，自動下載比對並更新（見 update_sources.py）。

關鍵字檔（.txt、.csv、.xlsx）：
  - 一行一個關鍵字。同一行可用英文逗號放多個。每個關鍵字各一張工作表。
  - .xlsx 只讀第一個工作表的第一欄。
  - 空白行與 # 開頭的行會略過。
  - 「字母 + 2 位數字」開頭的視為 ATC 代碼（例：C01BB01、C01BB、A10），包含下層代碼。
  - 其他視為成分名稱（英文），不分大小寫，比對完整單字：
      1. 先查 WHO ATC/DDD Index 第 5 層（成分）名稱，取得含此成分的 ATC 代碼（含複方，例：metformin and sitagliptin）。
      2. 再用這些 ATC 代碼比對健保 ATC、FDA 主項、FDA 次項，撈出藥品。
      3. 另外比對健保「成分」欄，補上 ATC 歸在其他成分的藥品（例：cefradine 注射劑附 lidocaine 溶劑）。

案件藥物清單（.xlsx，第一列有「類別或名稱」與「現行 ATC code」）：
  - 依類別分工作表，並產生/更新「<輸入檔名>_藥物清單搜尋維護檔.xlsx」（一列一個代碼，可設定是否納入）。
  - 撈取規則見本檔「案件藥物清單：撈取規則」區塊。

輸出：每個健保價格版本一列。先放藥品基本資料，後面放 FDA 43 的成分（寬表：成分N名稱、成分N含量、成分N單位）。

字典表（medication_dictionary.csv、medication_license_atc.csv、medication_build_report.json）
由 build_medication_dictionary.py 產生。啟動時的資料來源檢查會在來源更新或字典表不存在時自動執行它。
FDA 43（詳細處方成分）：gov_rawdata/43_2.csv。
WHO ATC 資料：who_atc/atc_ddd_index_*.xlsx（who_atc_scraper.py 爬取，取檔名最新的一份）。
  who_atc/ 沒有檔案時，改讀 medication_mapping/DB/ 的舊版。
"""
import argparse
import csv
import json
import re
import sys
from collections import Counter
from datetime import date
from pathlib import Path

import pandas as pd
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

from update_sources import check_on_start
import atc_rules

HERE = Path(__file__).resolve().parent
NHI_RAW = HERE / "gov_rawdata" / "A21030000I-E41001-001.csv"
DICTIONARY = HERE / "medication_dictionary.csv"
LICENSE_ATC = HERE / "medication_license_atc.csv"
BUILD_REPORT = HERE / "medication_build_report.json"
# 詳細處方成分。來源：https://data.gov.tw/dataset/9121
# 下載：https://data.fda.gov.tw/data/opendata/export/43/csv（ZIP，內含 43_2.csv）
FDA43 = HERE / "gov_rawdata" / "43_2.csv"
# who_atc_scraper.py 的輸出。舊版（medication_mapping 爬取）在 medication_mapping/DB，作為備用。
WHO_ATC_DIRS = [HERE / "who_atc", HERE / "medication_mapping" / "DB"]
WHO_ATC_GLOB = "atc_ddd_index_*.xlsx"
WHO_SUBSTANCE_LEVEL = "5"

ATC_PATTERN = re.compile(r"^[A-Z]\d{2}[A-Z0-9]{0,4}$")
INGREDIENT_PATTERN = re.compile(r"^(?P<name>.*\S)\s+(?P<value>\d*\.?\d+)\s*(?P<unit>\S.*?)?\s*$")
HEADER_WORDS = {"關鍵字", "keyword", "keywords", "成分", "atc", "查詢"}
INVALID_FILENAME = re.compile(r'[\\/:*?"<>|]')
INVALID_SHEET = re.compile(r"[\[\]:*?/\\]")
GUIDE_SHEET = "說明"
EXCEL_MAX_ROWS = 1_048_575

BASE_COLUMNS = [
    "許可證字號", "健保代碼", "藥品名稱(中文)", "藥品名稱(英文)", "單複方", "劑型",
    "許可證有效起日", "許可證有效迄日", "許可證註銷日期", "健保起日", "健保迄日", "藥價",
    "ATC代碼_健保", "ATC代碼_FDA主項", "ATC代碼_FDA次項",
]
BASE_WIDTHS = [22, 12, 28, 36, 8, 14, 12, 12, 12, 12, 12, 8, 12, 12, 24]
INGREDIENT_FIELDS = [("名稱", 30), ("含量", 10), ("單位", 8)]
DATE_COLUMNS = {"許可證有效起日", "許可證有效迄日", "許可證註銷日期", "健保起日", "健保迄日"}
ONLY_INGREDIENT = ["成分欄"]


# ---------- 匯入關鍵字 ----------

def read_text(path):
    for encoding in ("utf-8-sig", "cp950"):
        try:
            return path.read_text(encoding=encoding)
        except UnicodeDecodeError:
            continue
    raise ValueError(f"無法判斷 {path.name} 的編碼。請另存為 UTF-8。")


def read_keywords(path):
    """回傳去除重複的關鍵字清單，保留原順序。"""
    suffix = path.suffix.lower()
    if suffix in (".txt", ".csv"):
        lines = read_text(path).splitlines()
    elif suffix == ".xlsx":
        sheet = pd.read_excel(path, header=None, dtype=str).fillna("")
        lines = sheet.iloc[:, 0].tolist() if not sheet.empty else []
    else:
        raise ValueError(f"不支援 {suffix}。請用 .txt、.csv 或 .xlsx。")

    keywords, seen = [], set()
    for line_no, line in enumerate(lines):
        line = str(line).strip()
        if not line or line.startswith("#"):
            continue
        for word in line.split(","):
            word = word.strip().strip('"').strip()
            if not word or (line_no == 0 and word.lower() in HEADER_WORDS):
                continue
            if word.upper() not in seen:
                seen.add(word.upper())
                keywords.append(word)
    return keywords


def ask_case_number(given):
    case = given
    while True:
        if case is None:
            case = input("請輸入案件編號：")
        case = case.strip()
        if case and not INVALID_FILENAME.search(case):
            return case
        print('案件編號不可空白，也不可包含 \\ / : * ? " < > |')
        case = None


# ---------- 載入資料 ----------

def roc_to_date(value):
    """民國 YYYMMDD 轉西元日期。9991231 轉成 2910-12-31。"""
    value = str(value).strip().zfill(7)
    if not value.isdigit():
        return None
    return date(int(value[:3]) + 1911, int(value[3:5]), int(value[5:7]))


def slash_to_date(value):
    """FDA 日期 YYYY/MM/DD 轉西元日期。空白或格式不符回傳 None。"""
    parts = str(value).strip().split("/")
    if len(parts) != 3 or not all(p.isdigit() for p in parts):
        return None
    try:
        return date(int(parts[0]), int(parts[1]), int(parts[2]))
    except ValueError:
        return None


def to_number(value):
    value = str(value).strip()
    try:
        return float(value) if value else None
    except ValueError:
        return None


def split_plus(text):
    """依 + 拆開，但括號內的 + 不拆。例：MASTIGEN (=LIVER STOMACH POWDER+INTRINSIC FACTOR) 120 MG。

    健保字串常有被截斷、沒有關上的括號。所以 ( 要在下一個 ( 之前遇到 )，才算括號。
    """
    pieces, start, i = [], 0, 0
    while i < len(text):
        if text[i] == "(":
            close, reopen = text.find(")", i + 1), text.find("(", i + 1)
            if close != -1 and (reopen == -1 or close < reopen):
                i = close
        elif text[i] == "+":
            pieces.append(text[start:i])
            start = i + 1
        i += 1
    pieces.append(text[start:])
    return pieces


def split_ingredients(text):
    """把健保成分字串依 + 拆開，每個成分拆成名稱、數值、單位。"""
    pieces = [p.strip() for p in split_plus(str(text)) if p.strip()] or [""]
    result = []
    for order, piece in enumerate(pieces, 1):
        m = INGREDIENT_PATTERN.match(piece)
        if m:
            result.append((order, m["name"], float(m["value"]), m["unit"] or ""))
        else:
            result.append((order, piece, None, ""))
    return result


def format_amount(value):
    """6.000000 → 6；0.570000 → 0.57。"""
    return f"{value:f}".rstrip("0").rstrip(".")


def load_fda_ingredients():
    """讀取 FDA 43。回傳 {許可證字號: [(成分名稱, 含量, 單位), ...]}，依 43 號出現順序。

    - 同一許可證的同一成分代碼只留一筆（多個版本會重複列出）。
    - 含量空白時，用「含量描述」（多為原料藥純度，例：98.0-102.0）。
    - 同一成分有多種含量或單位時，以 " | " 串接（例：250 | 500 | 750）。只有一種數字時，存成數字。
    """
    if not FDA43.exists():
        sys.exit(f"找不到 {FDA43}。請下載 FDA 43 詳細處方成分資料集。")
    fda = pd.read_csv(FDA43, dtype=str, keep_default_na=False, encoding="utf-8-sig")
    names = fda[fda["成分名稱"].str.strip() != ""].drop_duplicates("成分代碼").set_index("成分代碼")["成分名稱"]
    result = {}
    for license_no, group in fda.groupby("許可證字號", sort=False):
        items = {}
        for code, amount_text, description, unit in group[["成分代碼", "含量", "含量描述", "含量單位"]].itertuples(index=False):
            amounts, units = items.setdefault(code, ([], []))
            number = to_number(amount_text)
            amount = format_amount(number) if number is not None else description.strip()
            if amount and amount not in amounts:
                amounts.append(amount)
            if unit.strip() and unit.strip() not in units:
                units.append(unit.strip())
        result[license_no] = [
            (names.get(code, "").strip(),
             float(amounts[0]) if len(amounts) == 1 and to_number(amounts[0]) is not None else " | ".join(amounts),
             " | ".join(units))
            for code, (amounts, units) in items.items()
        ]
    return result


def load_who_atc():
    """讀取最新一份 WHO ATC/DDD Index。回傳 (表格, 版本說明)。

    表格欄位：atc_code、name、level。檔名格式 atc_ddd_index_<WHO更新日>_<爬取時間>.xlsx。
    """
    for folder in WHO_ATC_DIRS:
        files = sorted(folder.glob(WHO_ATC_GLOB), key=lambda p: p.name)
        if files:
            break
    else:
        sys.exit("找不到 WHO ATC 資料。請先執行 python who_atc_scraper.py。")
    path = files[-1]
    raw = pd.read_excel(path, dtype=str).fillna("")
    who = pd.DataFrame({
        "atc_code": raw["ATC代碼"].str.strip(),
        "name": raw["藥品/類別名稱"].str.strip(),
        "level": raw["層級"].str.strip(),
    })
    who = who[who["atc_code"] != ""].drop_duplicates("atc_code")
    parts = path.stem.split("_")
    version = f"WHO 更新日 {parts[3]}" if len(parts) >= 4 else path.name
    return who, f"{version}（{path.name}）"


def load_data():
    for path in (NHI_RAW, DICTIONARY, LICENSE_ATC):
        if not path.exists():
            sys.exit(f"找不到 {path.name}。請確認網路後執行 python update_sources.py --force"
                     "（下載原始資料並產生字典表）。")
    read = dict(dtype=str, keep_default_na=False, encoding="utf-8-sig")
    nhi = pd.read_csv(NHI_RAW, **read)
    nhi["ATC代碼"] = nhi["ATC代碼"].str.strip()

    dictionary = pd.read_csv(DICTIONARY, **read)
    dictionary = dictionary[dictionary["nhi_code"] != ""].set_index("nhi_code")

    who, who_version = load_who_atc()
    who_substances = who[who["level"] == WHO_SUBSTANCE_LEVEL].set_index("atc_code")["name"]

    # ATC 名稱：WHO 優先，WHO 沒有的代碼用 FDA 的名稱補。
    atc = pd.read_csv(LICENSE_ATC, **read)
    fda_names = atc.drop_duplicates("atc_code").set_index("atc_code")["atc_name_en"]
    who_names = who.set_index("atc_code")["name"]
    atc_names = who_names.combine_first(fda_names)

    as_of = ""
    if BUILD_REPORT.exists():
        as_of = json.loads(BUILD_REPORT.read_text(encoding="utf-8")).get("as_of", "")
    return nhi, dictionary, atc_names, who_substances, as_of, who_version, set(who_names.index)


# ---------- 查詢 ----------

def word_regex(keyword):
    return re.compile(rf"(?<![A-Za-z0-9]){re.escape(keyword)}(?![A-Za-z0-9])", re.IGNORECASE)


def atc_sources(dictionary):
    """每個健保代碼的 ATC 來源：健保 ATC、FDA 主項、FDA 次項。"""
    secondary = dictionary["fda_atc_secondary"].map(lambda s: [c for c in s.split(" | ") if c])
    return dictionary["nhi_atc"], dictionary["fda_atc_primary"], secondary


def codes_by_atc_prefixes(prefixes, dictionary, label_prefix=""):
    """回傳 {健保代碼: [找到方式]}，比對健保 ATC、FDA 主項、FDA 次項，包含下層代碼。"""
    nhi_atc, primary, secondary = atc_sources(dictionary)
    prefixes = tuple(prefixes)
    found = {}
    if not prefixes:
        return found
    for code in dictionary.index[nhi_atc.str.startswith(prefixes)]:
        found.setdefault(code, []).append(f"{label_prefix}健保ATC")
    for code in dictionary.index[primary.str.startswith(prefixes) & (primary != "")]:
        found.setdefault(code, []).append(f"{label_prefix}FDA主項")
    for code in dictionary.index[secondary.map(lambda cs: any(c.startswith(prefixes) for c in cs))]:
        found.setdefault(code, []).append(f"{label_prefix}FDA次項")
    return found


def search(keyword, nhi, dictionary, who_substances):
    """回傳 (類型, {健保代碼: 找到方式}, 符合的 ATC 代碼清單, 成分比對用的 regex 或 None)。

    成分：先查 WHO ATC 第 5 層名稱取得 ATC 代碼，再用 ATC 代碼撈藥品；另比對健保成分欄。
    """
    upper = keyword.upper()
    if ATC_PATTERN.match(upper):
        return "ATC代碼", codes_by_atc_prefixes([upper], dictionary), [upper], None

    rx = word_regex(keyword)
    atc_hits = sorted(who_substances.index[who_substances.str.contains(rx)])
    found = codes_by_atc_prefixes(atc_hits, dictionary, "WHO ATC→")
    for code in nhi.loc[nhi["成分"].str.contains(rx), "藥品代號"].unique():
        found.setdefault(code, []).append("成分欄")
    return "成分", found, atc_hits, rx


def atc_drug_index(dictionary):
    """{ATC 代碼: 健保代碼集合}。來源：健保 ATC、FDA 主項、FDA 次項。"""
    nhi_atc, primary, secondary = atc_sources(dictionary)
    index = {}
    for series in (nhi_atc, primary, secondary.explode()):
        for code, atc in series.items():
            if isinstance(atc, str) and atc:
                index.setdefault(atc, set()).add(code)
    return index


def has_drugs(prefix, index):
    return any(atc.startswith(prefix) for atc in index)


def checked_atc_codes(kind, keyword, atc_hits, who_substances):
    """要檢查「健保有沒有藥品」的 ATC 代碼。

    成分：WHO 第 5 層符合的代碼。ATC代碼：此代碼下的 WHO 第 5 層代碼；WHO 沒有時，用輸入的代碼。
    """
    if kind == "成分":
        return atc_hits
    upper = keyword.upper()
    return sorted(c for c in who_substances.index if c.startswith(upper)) or [upper]


REASON_LABELS = {  # 找到方式（去掉「WHO ATC→」）→ 納入原因
    "健保ATC": "健保 ATC 符合",
    "FDA主項": "FDA 主項符合",
    "FDA次項": "FDA 次項符合",
    "成分欄": "成分欄含關鍵字",
}


def inclusion_reasons(codes, found):
    """這些藥品代碼被納入工作表的原因與藥品代碼數。例：FDA 次項符合 9 個、成分欄含關鍵字 10 個。"""
    counts = Counter()
    for code in codes:
        ways = {way.removeprefix("WHO ATC→") for way in found[code]}
        counts.update(ways)
    return "、".join(f"{label} {counts[way]} 個" for way, label in REASON_LABELS.items() if counts[way])


def atc_overlap(results, atc_names):
    """第二部分：健保 ATC 出現在 2 個以上工作表。依工作表數、ATC 代碼排序。"""
    by_atc = {}
    for r in results:
        pairs = r["table"][["健保代碼", "ATC代碼_健保"]].drop_duplicates()
        for code, atc in pairs.itertuples(index=False):
            if atc:
                by_atc.setdefault(atc, {}).setdefault(r["sheet"], set()).add(code)
    found_by_sheet = {r["sheet"]: r["found"] for r in results}
    rows = []
    for atc, sheets in by_atc.items():
        if len(sheets) < 2:
            continue
        counts = Counter(c for codes in sheets.values() for c in codes)
        reasons = "\n".join(f"{sheet}：{inclusion_reasons(codes, found_by_sheet[sheet])}"
                            for sheet, codes in sheets.items())
        rows.append([atc, reasons, atc_names.get(atc, ""), len(sheets),
                     len(counts), sum(1 for n in counts.values() if n > 1)])
    return sorted(rows, key=lambda row: (-row[3], row[0]))


def ingredient_columns(count):
    return [f"成分{i}{field}" for i in range(1, count + 1) for field, _ in INGREDIENT_FIELDS]


def build_rows(found, nhi, dictionary, ingredients):
    """每個健保價格版本一列。先放基本資料，後面放 FDA 43 的成分（寬表）。"""
    versions = nhi[nhi["藥品代號"].isin(found.keys())]
    rows = []
    for v in versions.itertuples(index=False):
        code = v.藥品代號
        info = dictionary.loc[code] if code in dictionary.index else None
        license_no = info["license_no"] if info is not None else ""
        row = {
            "許可證字號": license_no,
            "健保代碼": code,
            "藥品名稱(中文)": v.藥品中文名稱,
            "藥品名稱(英文)": v.藥品英文名稱,
            "單複方": v.單複方.strip(),
            "劑型": v.劑型.strip(),
            "許可證有效起日": slash_to_date(info["license_issue_date"]) if info is not None else None,
            "許可證有效迄日": slash_to_date(info["license_valid_until"]) if info is not None else None,
            "許可證註銷日期": slash_to_date(info["cancel_date"]) if info is not None else None,
            "健保起日": roc_to_date(v.有效起日),
            "健保迄日": roc_to_date(v.有效迄日),
            "藥價": to_number(v.支付價),
            "ATC代碼_健保": v.ATC代碼,
            "ATC代碼_FDA主項": info["fda_atc_primary"] if info is not None else "",
            "ATC代碼_FDA次項": info["fda_atc_secondary"] if info is not None else "",
        }
        for i, values in enumerate(ingredients.get(license_no, []), 1):
            for (field, _), value in zip(INGREDIENT_FIELDS, values):
                row[f"成分{i}{field}"] = value
        rows.append(row)
    count = max((len(ingredients.get(r["許可證字號"], [])) for r in rows), default=0)
    table = pd.DataFrame(rows, columns=BASE_COLUMNS + ingredient_columns(count))
    return table.sort_values(["健保代碼", "健保起日"], kind="stable").reset_index(drop=True)


# ---------- 匯出 ----------

def sheet_name(keyword, used):
    base = INVALID_SHEET.sub("_", keyword).strip("'") or "關鍵字"
    name, n = base[:31], 2
    while name.lower() in used:
        suffix = f"~{n}"
        name, n = base[:31 - len(suffix)] + suffix, n + 1
    used.add(name.lower())
    return name


def format_sheet(ws, widths):
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions
    for i, width in enumerate(widths, 1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = width


# ---------- 說明頁 ----------

GUIDE_WIDTHS = [22, 60, 30, 12, 12, 14, 10, 12, 16, 10, 30]
HEADER_FILL = PatternFill("solid", fgColor="1F3864")
HEADER_FONT = Font(bold=True, color="FFFFFF")
TITLE_FONT = Font(bold=True, size=16, color="1F3864")
SECTION_FONT = Font(bold=True, size=13, color="1F3864")
THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
WRAP = Alignment(wrap_text=True, vertical="top")

STEPS = [
    "看「第一部分」。確認每個工作表的健保代碼數。",
    "看「健保沒有藥品的 ATC 代碼」。這些成分在台灣健保沒有藥品，所以沒有資料。",
    "打開關鍵字的工作表。",
    "以「健保代碼」去除重複。然後計算藥品數。",
    "合併多個工作表前，看「第二部分」。同一個健保代碼只算一次。",
]
CAUTIONS = [
    ("一列", "一列是一個健保價格版本。一個健保代碼通常有多列（藥價或健保起訖日不同）。"),
    ("許可證有效起日、迄日", "取自 FDA 36。起日是發證日。迄日是最新一次展延後的有效日。"),
    ("許可證註銷日期", "取自 FDA 36。空白表示沒有註銷。有值時，許可證在此日註銷，與有效迄日無關。"),
    ("健保迄日 2910-12-31", "表示至今仍生效。健保原始值是 9991231。"),
    ("許可證字號空白", "健保代碼找不到許可證（例：X 開頭的專案進口藥）。這些列沒有 FDA ATC 與成分。"),
    ("ATC代碼_FDA次項", "多個代碼以「 | 」分隔。會找到複方中的次要成分。不需要時，用篩選排除。"),
    ("成分欄位", "取自 FDA 43（詳細處方成分），依許可證串接。成分N名稱、成分N含量、成分N單位為一組。"),
    ("成分的順序", "依 FDA 43 的登錄順序。同一成分在不同藥品的順序可能不同。"),
    ("含量有「 | 」", "同一許可證有多個版本（含量不同）。FDA 43 無法對應到個別健保代碼，所以列出全部含量。"),
    ("含量是範圍或文字", "FDA 43 沒有含量數字，改用含量描述。多為原料藥純度（例：98.0-102.0，單位 %）。"),
    ("ATC名稱（說明頁）", "取自 WHO。WHO 沒有的代碼，用 FDA 的名稱。"),
    ("成分查詢", "只比對 WHO 第 5 層（成分）名稱。複方也算。要查類別，請輸入 ATC 代碼。"),
    ("只從成分欄找到（第一部分）", "健保有 ATC，但 ATC 歸在其他成分。例：cefradine 注射劑附 lidocaine 溶劑。"),
    ("沒有名稱的 ATC", "有些健保 ATC 代碼不在 WHO 與 FDA 中，多為 91–99 結尾。這些藥品只能由成分欄找到。"),
]
GLOSSARY = [
    ("健保代碼", "健保藥品代碼，10 碼。"),
    ("ATC 代碼", "WHO 的藥品分類代碼。共 5 層。第 5 層（7 碼）是成分。"),
    ("ATC代碼_健保", "健保藥品檔的「ATC代碼」欄。"),
    ("ATC代碼_FDA主項、FDA次項", "FDA 41 號資料集的 ATC。一張許可證最多 1 個主項，可有多個次項。"),
    ("WHO ATC→", "找到方式。先由 WHO 成分名稱取得 ATC 代碼，再用此代碼找到藥品。"),
    ("成分欄", "找到方式。健保藥品檔的「成分」欄含關鍵字。"),
    ("健保 ATC 符合", "納入原因。藥品的健保 ATC 是查詢到的 ATC 代碼，或在其下層。"),
    ("FDA 主項符合、FDA 次項符合", "納入原因。藥品許可證的 FDA 主項或次項是查詢到的 ATC 代碼。"),
    ("成分欄含關鍵字", "納入原因。健保藥品檔的「成分」欄含關鍵字。"),
    ("健保沒有藥品","健保 ATC、FDA 主項、FDA 次項都沒有此 ATC 代碼的健保藥品。"),
    ("單複方、劑型", "來自「健保用藥資料表」（A21030000I-E41001-001.csv）的「單複方」「劑型」欄。依每個健保價格版本列出。"),
    ("藥價", "健保支付價。0 表示未給付。"),
]


class GuideWriter:
    """由上往下寫說明頁：標題、段落、表格。"""

    def __init__(self, ws):
        self.ws, self.row = ws, 1
        for i, width in enumerate(GUIDE_WIDTHS, 1):
            ws.column_dimensions[ws.cell(1, i).column_letter].width = width

    def title(self, text):
        self.ws.cell(self.row, 1, text).font = TITLE_FONT
        self.row += 2

    def section(self, text):
        self.ws.cell(self.row, 1, text).font = SECTION_FONT
        self.row += 1

    def line(self, text):
        self.ws.cell(self.row, 1, text)
        self.row += 1

    def table(self, headers, rows, empty="沒有資料。"):
        for col, header in enumerate(headers, 1):
            cell = self.ws.cell(self.row, col, header)
            cell.fill, cell.font, cell.border, cell.alignment = HEADER_FILL, HEADER_FONT, BORDER, WRAP
        self.row += 1
        if not rows:
            self.ws.cell(self.row, 1, empty)
            self.row += 1
        for values in rows:
            for col, value in enumerate(values, 1):
                cell = self.ws.cell(self.row, col, value)
                cell.border, cell.alignment = BORDER, WRAP
            self.row += 1
        self.row += 1


def write_guide(ws, case, keywords, results, overlap, atc_names, as_of, who_version,
                sheets_text="「說明」之後，每個關鍵字一張。", extra_sections=()):
    g = GuideWriter(ws)
    g.title(f"{case} 藥品清單說明")

    g.section("基本資料")
    g.table(["項目", "內容"], [
        ("案件編號", case),
        ("產生日", f"{date.today():%Y-%m-%d}"),
        ("關鍵字數", len(keywords)),
        ("健保、FDA 資料基準日", as_of or "未知"),
        ("WHO ATC 版本", who_version),
        ("工作表", sheets_text),
    ])

    for title, headers, rows in extra_sections:
        g.section(title)
        g.table(headers, rows)

    g.section("使用步驟")
    g.table(["步驟", "動作"], list(enumerate(STEPS, 1)))

    g.section("第一部分：各工作表的藥品數")
    g.table(
        ["工作表", "查詢的ATC代碼", "關鍵字", "判定類型", "健保代碼數", "只從成分欄找到",
         "列數", "查詢的ATC數", "健保沒有藥品的ATC數", "最多成分數", "備註"],
        [(r["sheet"], "、".join(r["checked"]), r["keyword"], r["kind"], len(r["found"]),
          r["only_ingredient"], len(r["table"]), len(r["checked"]), len(r["missing"]),
          r["ingredient_count"], r["remark"])
         for r in results],
    )

    g.section("健保沒有藥品的 ATC 代碼")
    g.line("下列 ATC 代碼符合查詢。健保 ATC、FDA 主項、FDA 次項都沒有此代碼的健保藥品。")
    g.table(["工作表", "ATC名稱", "ATC代碼"],
            [(r["sheet"], atc_names.get(c, ""), c) for r in results for c in r["missing"]],
            empty="每個 ATC 代碼都有健保藥品。")

    g.section("第二部分：出現在多個工作表的 ATC 代碼")
    g.line("依各工作表的「ATC代碼_健保」欄統計。")
    g.line("合併工作表時，「重複的藥品代碼數」的藥品只算一次。")
    g.line("「工作表與納入原因」說明此 ATC 的藥品為什麼在該工作表。一個藥品可有多個原因。")
    g.line("只有「健保 ATC 符合」表示此 ATC 是查詢到的代碼。其他原因表示藥品由別的方式納入，此 ATC 只是藥品的健保 ATC。")
    g.table(["ATC代碼", "工作表與納入原因", "ATC名稱", "工作表數", "藥品代碼數", "重複的藥品代碼數"], overlap,
            empty="沒有 ATC 代碼出現在多個工作表。")

    g.section("注意事項")
    g.table(["項目", "說明"], CAUTIONS)

    g.section("名詞")
    g.table(["名詞", "意思"], GLOSSARY)


# =====================================================================
# 案件藥物清單：撈取規則
# 依 examples/CASE001/CASE001_討論藥物清單的輸入輸出格式.docx。
# 規則要調整時，只改這個區塊。
# =====================================================================

# 輸入檔欄位（第一列標題）。比對時不分大小寫、忽略空白。「工作表名稱」可不提供。
CASE_COLUMNS = {
    # 新格式（匯入範例）：類別、英文名稱、ATC code、健保代碼、備註
    "category_new": "類別",
    "name_en_new": "英文名稱",
    "atc": "ATC code",
    "nhi": "健保代碼",
    # 舊格式（仍可讀）
    "category": "類別或名稱",
    "sheet": "工作表名稱",
    "name_zh": "中文名稱",
    "name_en": "English",
    "atc_current": "現行 ATC code",
    "atc_history": "歷史 ATC code",
    "page": "IFR_page",
    "note": "備註",
}
CASE_REQUIRED = ("category", "atc_current")          # 舊格式必填
CASE_REQUIRED_NEW = ("name_en_new", "atc")             # 新格式必填：英文名稱、ATC code

# 一格多個 ATC 代碼時的分隔符號：逗號（全形、半形）、頓號、分號、空白、換行。
CODE_SEPARATOR = re.compile(r"[,，、;；\s]+")
# 一格多個藥名時的分隔符號（別名或複方成分都算，比對時任一個符合即可）。例：Fluorouracil／5-FU。
NAME_SEPARATOR = re.compile(r"[／/]")
# 視為空白的寫法。例：歷史 ATC 欄的「—」。
EMPTY_MARKS = {"—", "–", "-", "－", "NA", "N/A", "無"}

# ATC 代碼的「*」表示模糊搜尋（例：N02AA* = N02AA 下全部代碼）。
# 「*」前已有完整 7 碼時，只取 7 碼（例：N02AA59* = N02AA59）。
# 沒有「*」的上層碼（例：C09DA）也包含全部下層。
WILDCARD = "*"
FULL_ATC_LENGTH = 7

# 檢查代碼時比對的資料庫。現行碼：WHO、健保、FDA。歷史碼：只比對健保與 FDA（WHO 現行版已無舊碼）。
CHECK_WHO_FOR = {"現行"}

# 撈取形式。依輸入列有沒有藥名、有沒有歷史 ATC 判定。
#   name_filter：撈出後，只保留名稱或成分含藥名的藥品，其餘放到「名稱不符排除」工作表。
# 12/15 決議：只用 ATC 比對，不做名稱比對（R11）。保留 1、2 只為相容舊維護檔。
CASE_FORMS = {
    1: {"label": "只看 ATC", "when": "全部", "how": "用 ATC 撈出，全部保留", "name_filter": False},
    2: {"label": "只看 ATC", "when": "全部", "how": "用 ATC 撈出，全部保留", "name_filter": False},
    3: {"label": "只看 ATC", "when": "全部", "how": "用 ATC 撈出，全部保留", "name_filter": False},
}

# 名稱比對的欄位與方式。
NAME_MATCH_FIELDS = "健保藥品中英文名稱、健保成分欄、FDA 中英文品名、FDA 主成分、FDA 43 成分名稱"
NAME_MATCH_MIN_WORD = 3  # 英文單字少於此字元數不拿來比對，避免太短的字到處符合
NAME_MATCH_HOW = ("模糊搜尋：英文藥名依空白拆成單字，任一單字出現即保留（子字串、不分大小寫，"
                  "例：Calcium folinate 只要含 CALCIUM 或 FOLINATE）；"
                  f"少於 {NAME_MATCH_MIN_WORD} 個字元的單字不用。中文藥名以整個名稱比對子字串")


def case_form(row):
    """撈取形式：只看 ATC（R11）。"""
    return 3


def case_sheet_base(category, override=""):
    """工作表名稱。有「工作表名稱」欄時用它。

    「中文 (English)」改成「中文_English」（例：β 阻斷劑_β-blockers）；超過 31 字時只留中文。
    """
    if override:
        return override
    m = re.match(r"^(.*?)\s*[(（](.*)[)）]\s*$", category)
    if not m:
        return category
    zh, en = m[1].strip(), m[2].strip()
    combined = f"{zh}_{en}"
    return combined if len(combined) <= 31 else zh


def parse_codes(text):
    """一格 ATC 拆成 [(原始寫法, 代碼, 是否模糊搜尋)]。代碼只留英數字並轉大寫。

    有 * 時為模糊搜尋；* 前已有完整 7 碼時取 7 碼（例：N02AA59* → N02AA59）。
    """
    result = []
    for raw in CODE_SEPARATOR.split(str(text).strip()):
        if raw and raw.upper() not in EMPTY_MARKS:
            code = re.sub(r"[^A-Za-z0-9]", "", raw).upper()
            wildcard = WILDCARD in raw
            if wildcard:
                code = code[:FULL_ATC_LENGTH]
            result.append((raw, code, wildcard))
    return result


def parse_names(*texts):
    names = []
    for text in texts:
        for name in NAME_SEPARATOR.split(str(text)):
            name = name.strip()
            if name and name.upper() not in EMPTY_MARKS and name not in names:
                names.append(name)
    return names


def name_patterns(aliases):
    """藥名轉成比對用的 regex 清單，任一符合即保留（規則見 NAME_MATCH_HOW）。"""
    words = []
    for name in aliases:
        if re.search(r"[一-鿿]", name):
            words.append(name)
        else:
            words += [w for w in name.split() if len(w) >= NAME_MATCH_MIN_WORD]
    return [re.compile(re.escape(w), re.IGNORECASE) for w in dict.fromkeys(words)]


def name_matches(patterns, text):
    return any(p.search(text) for p in patterns)


def code_checks(code_row, row_codes, duplicates, who_codes, atc_names, counts):
    """一個代碼的檢查訊息。回傳 (訊息清單, 預設是否納入)。解析訊息來自 atc_rules。"""
    raw, code, kind = code_row["raw"], code_row["code"], code_row["kind"]
    status, rule_msg = code_row.get("status", "採用"), code_row.get("rule_msg", "")
    if not code or not ATC_PATTERN.match(code):
        return [f"未採用：「{raw}」{rule_msg or '不是 ATC 代碼格式'}"], "N"
    messages, default = [], "Y"
    if status == "需確認":
        messages.append(f"需確認：{rule_msg}")
    elif rule_msg:
        messages.append(rule_msg)
    if kind == "排除":
        messages.append("排除碼：撈出後扣除此代碼開頭的藥品")
    if kind != "歷史" and code not in who_codes:
        messages.append("WHO 現行版無此代碼")
    for other in row_codes:
        if other and other != code and code.startswith(other) and kind != "排除":
            messages.append(f"已被同列的 {other} 涵蓋")
    if duplicates.get(code):
        messages.append(f"也出現在：{'、'.join(duplicates[code])}")
    if counts[1] == 0:
        messages.append("健保、FDA 查無藥品")
    return messages, default


# ---------- 案件藥物清單：讀取 ----------

CASE_HEADER_KEY = re.compile(r"\s+")


def header_key(text):
    return CASE_HEADER_KEY.sub("", str(text)).lower()


def is_case_list(path):
    """xlsx 第一列有「英文名稱」「ATC code」（新格式），或「類別或名稱」「現行 ATC code」（舊格式）。"""
    if path.suffix.lower() != ".xlsx":
        return False
    head = pd.read_excel(path, nrows=0)
    keys = {header_key(c) for c in head.columns}
    new = all(header_key(CASE_COLUMNS[k]) in keys for k in CASE_REQUIRED_NEW)
    old = all(header_key(CASE_COLUMNS[k]) in keys for k in CASE_REQUIRED)
    return new or old


def known_atc_codes(dictionary, who_codes):
    """字典裡所有出現過的 ATC 代碼（WHO＋健保＋FDA 主次項），用於展開範圍與中間 *。"""
    known = set(who_codes)
    known.update(c for c in dictionary["nhi_atc"] if c)
    known.update(c for c in dictionary["fda_atc_primary"] if c)
    for cell in dictionary["fda_atc_secondary"]:
        known.update(c for c in str(cell).split(" | ") if c)
    return {c.strip().upper() for c in known if c and c.strip()}


def parse_nhi_codes(text):
    return [c for c in re.split(r"[,，、;；/\s]+", str(text or "").strip()) if re.fullmatch(r"[A-Za-z0-9]{10}", c)]


def read_case_list(path, known=None):
    """回傳輸入列清單。每列含類別、英文名稱、解析後的代碼（atc_rules）、健保代碼與工作表名稱。"""
    raw = pd.read_excel(path, dtype=str).fillna("")
    columns = {header_key(c): c for c in raw.columns}
    rows, sheet_of = [], {}
    used = {GUIDE_SHEET.lower(), DIRECTORY_SHEET.lower(), EXCLUDED_SHEET.lower()}
    for i, r in raw.iterrows():
        def get(key):
            col = columns.get(header_key(CASE_COLUMNS[key]))
            return str(r[col]).strip() if col is not None else ""
        name_en = get("name_en_new") or get("name_en")
        name_zh = get("name_zh")
        category = get("category_new") or get("category") or name_en or name_zh
        sources = [(get("atc"), "現行"), (get("atc_current"), "現行"), (get("atc_history"), "歷史")]
        nhi_codes = parse_nhi_codes(get("nhi"))
        if not category and not any(t for t, _ in sources) and not nhi_codes:
            continue
        aliases = parse_names(name_en, name_zh)
        codes, items = [], []
        for text, col_kind in sources:
            if not text:
                continue
            parsed = atc_rules.parse_cell(text, known)
            for it in parsed["items"] + parsed["exclude"]:
                items.append(it)
                kind = "排除" if it["role"] == "排除" else ("歷史" if it["kind"] == "歷史" or col_kind == "歷史" else "現行")
                for code in (it["codes"] or [""]):
                    codes.append({"raw": it["raw"], "code": code, "kind": kind, "wildcard": False,
                                  "status": it["status"], "rule_msg": it["msg"], "aliases": parse_names(name_en)})
        row = {
            "line": i + 2, "category": category, "name_zh": name_zh, "name_en": name_en,
            "page": get("page"), "note": get("note"), "aliases": aliases, "codes": codes, "items": items,
            "nhi_codes": nhi_codes, "atc_text": "；".join(t for t, _ in sources if t),
        }
        row["form"] = case_form(row)
        key = get("sheet") or category
        if key not in sheet_of:
            sheet_of[key] = sheet_name(case_sheet_base(category, get("sheet")), used)
        row["sheet"] = sheet_of[key]
        row["label"] = row["name_en"] or row["name_zh"] or category
        rows.append(row)
    return rows


# ---------- 案件藥物清單：維護檔（一列一個 ATC 代碼） ----------

MAINTAIN_SUFFIX = "_藥物清單搜尋維護檔.xlsx"
MAINTAIN_SHEET = "代碼清單"
MAINTAIN_COLUMNS = [
    ("是否納入清單", 10), ("類別或名稱", 30), ("工作表名稱", 22), ("中文名稱", 18), ("English", 24),
    ("ATC", 10), ("代碼類型", 8), ("原始寫法", 10), ("檢查訊息", 46), ("WHO名稱", 30),
    ("健保代碼數_健保ATC", 12), ("健保代碼數_含FDA主次項", 12), ("撈取形式", 8), ("IFR_page", 8),
    ("輸入檔列號", 8), ("維護備註", 30),
]
MAINTAIN_GUIDE = [
    ("是否納入清單", "Y：此代碼用於撈取。N：不用。改成 N 後重新執行，輸出就不含此代碼撈到的藥品。重新執行時會保留你改的值。"),
    ("維護備註", "自由填寫，例如改成 N 的原因。重新執行時會保留。"),
    ("檢查訊息", "程式自動產生，每次執行重寫。有訊息的代碼請人工確認。"),
    ("健保代碼數_健保ATC", "健保 ATC 是此代碼（含下層）的健保代碼數。"),
    ("健保代碼數_含FDA主次項", "再加上 FDA 主項、次項是此代碼的健保代碼數。尚未做名稱比對。"),
    ("撈取形式", "形式一、二會再做名稱比對；形式三全部保留。見輸出檔「說明」的撈取規則。"),
    ("列的對應", "以「類別或名稱＋English（沒有時用中文名稱）＋ATC＋代碼類型」對應。輸入檔改了這些欄位，對應不到的列會回到預設值。"),
]


def maintain_key(category, name, code, kind):
    return (category.strip(), name.strip(), code.strip().upper(), kind.strip())


def read_maintenance(path):
    """讀取既有維護檔，回傳 {鍵: (是否納入清單, 維護備註)}。"""
    if not path.exists():
        return {}
    old = pd.read_excel(path, sheet_name=MAINTAIN_SHEET, dtype=str).fillna("")
    kept = {}
    for r in old.itertuples(index=False):
        r = r._asdict()
        name = r.get("English") or r.get("中文名稱", "")
        flag = "N" if str(r.get("是否納入清單", "")).strip().upper().startswith("N") else "Y"
        kept[maintain_key(r.get("類別或名稱", ""), name, r.get("ATC", ""), r.get("代碼類型", ""))] = (
            flag, r.get("維護備註", ""))
    return kept


def build_maintenance(rows, kept, dictionary, who_codes, atc_names):
    """每個代碼一列。是否納入清單：沿用維護檔的值，沒有時用預設值。結果也寫回 rows 的每個代碼。"""
    owners = {}
    for row in rows:
        for c in row["codes"]:
            owners.setdefault(c["code"], []).append(row)
    table = []
    for row in rows:
        row_codes = [c["code"] for c in row["codes"]]
        for c in row["codes"]:
            others = [f"{o['category']}（第 {o['line']} 列）" for o in owners[c["code"]] if o is not row]
            found = codes_by_atc_prefixes([c["code"]], dictionary) if ATC_PATTERN.match(c["code"]) else {}
            counts = (sum(1 for ways in found.values() if "健保ATC" in ways), len(found))
            messages, default = code_checks(c, row_codes, {c["code"]: others}, who_codes, atc_names, counts)
            key = maintain_key(row["category"], row["name_en"] or row["name_zh"], c["code"], c["kind"])
            flag, memo = kept.get(key, (default, ""))
            c["include"] = flag
            table.append([flag, row["category"], row["sheet"], row["name_zh"], row["name_en"], c["code"],
                          c["kind"], c["raw"], "；".join(messages), atc_names.get(c["code"], ""),
                          counts[0], counts[1], CASE_FORMS[row["form"]]["label"], row["page"], row["line"], memo])
    return pd.DataFrame(table, columns=[name for name, _ in MAINTAIN_COLUMNS])


def write_maintenance(path, table):
    from openpyxl.worksheet.datavalidation import DataValidation
    with pd.ExcelWriter(path, engine="openpyxl") as writer:
        table.to_excel(writer, sheet_name=MAINTAIN_SHEET, index=False)
        ws = writer.sheets[MAINTAIN_SHEET]
        format_sheet(ws, [w for _, w in MAINTAIN_COLUMNS])
        ws.freeze_panes = "B2"
        for cell in ws[1]:
            cell.fill, cell.font, cell.alignment = HEADER_FILL, HEADER_FONT, WRAP
        flag_fill = PatternFill("solid", fgColor="FFF2CC")
        no_fill = PatternFill("solid", fgColor="D9D9D9")
        msg_col = [name for name, _ in MAINTAIN_COLUMNS].index("檢查訊息") + 1
        for r in range(2, ws.max_row + 1):
            if ws.cell(r, msg_col).value:
                ws.cell(r, msg_col).fill = flag_fill
            if ws.cell(r, 1).value == "N":
                ws.cell(r, 1).fill = no_fill
        dv = DataValidation(type="list", formula1='"Y,N"', allow_blank=False,
                            error="請填 Y 或 N", showErrorMessage=True)
        dv.add(f"A2:A{max(ws.max_row, 2) + 500}")
        ws.add_data_validation(dv)

        guide = writer.book.create_sheet("欄位說明")
        guide.append(["欄位", "說明"])
        for item in MAINTAIN_GUIDE:
            guide.append(item)
        guide.column_dimensions["A"].width = 24
        guide.column_dimensions["B"].width = 100
        for cell in guide[1]:
            cell.fill, cell.font = HEADER_FILL, HEADER_FONT
        for line in guide.iter_rows(min_row=2):
            for cell in line:
                cell.alignment = WRAP


# ---------- 案件藥物清單：撈取 ----------

def drug_texts(codes, nhi, dictionary, ingredients):
    """{健保代碼: 名稱比對用的文字}。欄位見 NAME_MATCH_FIELDS。"""
    subset = nhi[nhi["藥品代號"].isin(codes)]
    texts = {}
    for code, group in subset.groupby("藥品代號"):
        parts = list(group["藥品英文名稱"]) + list(group["藥品中文名稱"]) + list(group["成分"])
        if code in dictionary.index:
            info = dictionary.loc[code]
            parts += [info["name_zh"], info["name_en"], info["main_ingredient"], info["nhi_ingredient"]]
            parts += [name for name, _, _ in ingredients.get(info["license_no"], [])]
        texts[code] = "\n".join(str(p) for p in parts if p)
    return texts


WAY_ORDER = ["健保ATC", "FDA主項", "FDA次項", "指定健保代碼"]
WAY_COLUMNS = ["找到方式", "只由FDA次項找到"]
CASE_PREFIX_COLUMNS = ["查詢藥名", "查詢ATC", *WAY_COLUMNS]  # 類別工作表在藥品欄位前多出的欄
CASE_PREFIX_WIDTHS = [24, 20, 22, 10]


def way_text(ways):
    """找到方式，固定順序（例：健保ATC、FDA主項）。共 7 種組合。"""
    return "、".join(w for w in WAY_ORDER if w in ways)


def only_secondary(ways):
    """只由 FDA 次項找到（健保 ATC、FDA 主項都不符合）時為 Y。多為複方中的一個成分。"""
    return "Y" if set(ways) == {"FDA次項"} else ""


def drug_atc_list(code, dictionary):
    """一個健保代碼的所有 ATC（健保、FDA 主項、FDA 次項）。"""
    if code not in dictionary.index:
        return []
    info = dictionary.loc[code]
    out = [info["nhi_atc"], info["fda_atc_primary"]] + str(info["fda_atc_secondary"]).split(" | ")
    return [c.strip().upper() for c in out if c and c.strip()]


def search_case_row(row, dictionary):
    """一個輸入列：用「是否納入清單 = Y」的代碼撈出，再扣除排除碼（R04），加上指定的健保代碼（R09）。

    回傳 {健保代碼: {找到方式}}、{健保代碼: {查詢ATC}}。
    扣除規則：藥品符合納入碼的 ATC 全部都落在排除碼底下時才扣除，避免複方被誤扣。
    """
    found, by_atc = {}, {}
    includes, excludes = [], []
    for c in row["codes"]:
        if c.get("include") != "Y" or not ATC_PATTERN.match(c["code"]):
            continue
        (excludes if c["kind"] == "排除" else includes).append(c["code"])
    for code in includes:
        for nhi_code, ways in codes_by_atc_prefixes([code], dictionary).items():
            found.setdefault(nhi_code, set()).update(ways)
            by_atc.setdefault(nhi_code, set()).add(code)
    removed = 0
    if excludes:
        inc, exc = tuple(includes), tuple(excludes)
        for nhi_code in list(found):
            hits = [a for a in drug_atc_list(nhi_code, dictionary) if a.startswith(inc)]
            if hits and all(a.startswith(exc) for a in hits):
                del found[nhi_code]
                by_atc.pop(nhi_code, None)
                removed += 1
    row["removed"] = removed
    for nhi_code in row.get("nhi_codes", []):
        found.setdefault(nhi_code, set()).add("指定健保代碼")
        by_atc.setdefault(nhi_code, set()).add("健保代碼")
    return found, by_atc


def run_case_search(rows, nhi, dictionary, ingredients, index):
    """依工作表彙整。回傳 (各工作表結果, 被名稱比對排除的列)。"""
    candidates = set()
    per_row = []
    for row in rows:
        found, by_atc = search_case_row(row, dictionary)
        per_row.append((row, found, by_atc))
        candidates.update(found)
    texts = drug_texts(candidates, nhi, dictionary, ingredients)

    sheets, excluded = {}, []
    for row, found, by_atc in per_row:
        form = CASE_FORMS[row["form"]]
        patterns = name_patterns(row["aliases"]) if form["name_filter"] else []
        kept = {}
        for code, ways in found.items():
            if patterns and not name_matches(patterns, texts.get(code, "")):
                excluded.append((row, code, by_atc[code], ways))
            else:
                kept[code] = ways
        row["kept"], row["excluded"] = len(kept), len(found) - len(kept)
        s = sheets.setdefault(row["sheet"], {"rows": [], "found": {}, "names": {}, "atcs": {}})
        s["rows"].append(row)
        for code, ways in kept.items():
            s["found"].setdefault(code, set()).update(ways)
            names = s["names"].setdefault(code, [])
            if row["label"] not in names:
                names.append(row["label"])
            s["atcs"].setdefault(code, set()).update(by_atc[code])

    results = []
    for name, s in sheets.items():
        table = build_rows(s["found"], nhi, dictionary, ingredients)
        if len(table) > EXCEL_MAX_ROWS:
            sys.exit(f"工作表「{name}」有 {len(table)} 列，超過 Excel 上限。")
        table.insert(0, "只由FDA次項找到", table["健保代碼"].map(lambda c: only_secondary(s["found"][c])))
        table.insert(0, "找到方式", table["健保代碼"].map(lambda c: way_text(s["found"][c])))
        table.insert(0, "查詢ATC", table["健保代碼"].map(lambda c: "、".join(sorted(s["atcs"][c]))))
        table.insert(0, "查詢藥名", table["健保代碼"].map(lambda c: "、".join(s["names"][c])))
        checked = [c["code"] for r in s["rows"] for c in r["codes"]
                   if c.get("include") == "Y" and c["kind"] != "排除" and ATC_PATTERN.match(c["code"])]
        checked = list(dict.fromkeys(checked))
        n_excluded = sum(r["excluded"] for r in s["rows"])
        results.append({
            "keyword": s["rows"][0]["category"], "kind": "、".join(dict.fromkeys(
                CASE_FORMS[r["form"]]["label"] for r in s["rows"])),
            "sheet": name, "table": table, "found": {c: list(w) for c, w in s["found"].items()},
            "checked": checked, "missing": [c for c in checked if not has_drugs(c, index)],
            "remark": f"名稱不符排除 {n_excluded} 個健保代碼" if n_excluded else ("" if s["found"] else "查無資料。"),
            "only_ingredient": 0,
            "ingredient_count": (len(table.columns) - len(BASE_COLUMNS) - len(CASE_PREFIX_COLUMNS))
                                // len(INGREDIENT_FIELDS),
        })
    return results, excluded


# ---------- 案件藥物清單：匯出 ----------

DIRECTORY_SHEET = "input目錄"
EXCLUDED_SHEET = "名稱不符排除"
BACK_LABEL = "← 回 input目錄"
LINK_FONT = Font(color="0563C1", underline="single")
BUTTON_FILL = PatternFill("solid", fgColor="DDEBF7")
BUTTON_FONT = Font(bold=True, color="1F3864")
REMINDER_FILL = PatternFill("solid", fgColor="FFF2CC")
REMINDER_FONT = Font(bold=True, color="C00000", underline="single")
DIRECTORY_COLUMNS = [
    ("類別", 30), ("對應的工作表名稱", 26), ("英文名稱", 26), ("ATC code（原文）", 40),
    ("排除", 16), ("健保代碼", 16), ("備註", 24), ("是否納入清單", 16), ("健保代碼數", 10), ("排除扣除數", 10),
]


def include_summary(row):
    """輸入列的是否納入清單：全部 Y → Y；全部 N → N；其他 → 部分（列出 N 的代碼）。"""
    flags = [c.get("include", "Y") for c in row["codes"]] or (["Y"] if row.get("nhi_codes") else [])
    if not flags or all(f == "N" for f in flags):
        return "N"
    if all(f == "Y" for f in flags):
        return "Y"
    return "部分（N：" + "、".join(c["code"] for c in row["codes"] if c.get("include") == "N") + "）"


def internal_link(cell, sheet):
    """活頁簿內連結（不是外部檔案連結）。"""
    from openpyxl.worksheet.hyperlink import Hyperlink
    cell.hyperlink = Hyperlink(ref=cell.coordinate, location=f"'{sheet}'!A1", display=str(cell.value))


def add_back_button(ws):
    ws.merge_cells("A1:B1")
    cell = ws["A1"]
    cell.value = BACK_LABEL
    internal_link(cell, DIRECTORY_SHEET)
    cell.fill, cell.font, cell.border = BUTTON_FILL, BUTTON_FONT, BORDER
    cell.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 22


def write_result_sheet(writer, name, table, widths):
    """資料表從第 2 列開始，第 1 列放回目錄按鈕。"""
    table.to_excel(writer, sheet_name=name, index=False, startrow=1)
    ws = writer.sheets[name]
    ws.sheet_view.tabSelected = False
    for i, width in enumerate(widths, 1):
        ws.column_dimensions[ws.cell(2, i).column_letter].width = width
    ws.freeze_panes = "C3"
    ws.auto_filter.ref = f"A2:{ws.cell(2, max(len(table.columns), 1)).column_letter}{max(ws.max_row, 2)}"
    for col_idx, col in enumerate(table.columns, 1):
        if col in DATE_COLUMNS:
            for (cell,) in ws.iter_rows(min_row=3, min_col=col_idx, max_col=col_idx):
                cell.number_format = "yyyy-mm-dd"
    add_back_button(ws)


def write_directory(ws, rows):
    for col, (header, width) in enumerate(DIRECTORY_COLUMNS, 1):
        cell = ws.cell(1, col, header)
        cell.fill, cell.font, cell.border, cell.alignment = HEADER_FILL, HEADER_FONT, BORDER, WRAP
        ws.column_dimensions[cell.column_letter].width = width
    for r, row in enumerate(rows, 2):
        values = [
            row["category"], row["sheet"], row["name_en"] or row["name_zh"], row.get("atc_text", ""),
            "、".join(dict.fromkeys(c["raw"] for c in row["codes"] if c["kind"] == "排除")),
            "、".join(row.get("nhi_codes", [])), row["note"], include_summary(row),
            row.get("kept", 0), row.get("removed", 0),
        ]
        for col, value in enumerate(values, 1):
            cell = ws.cell(r, col, value)
            cell.border, cell.alignment = BORDER, WRAP
        internal_link(ws.cell(r, 2), row["sheet"])
        ws.cell(r, 2).font = LINK_FONT
    ws.freeze_panes = "C2"
    last = ws.cell(1, len(DIRECTORY_COLUMNS)).column_letter
    ws.auto_filter.ref = f"A1:{last}{max(len(rows) + 1, 2)}"


def add_excluded_reminder(ws, rows, last_col):
    """表格下方空一列，提醒「名稱不符排除」有資料（連到該工作表）。沒有排除時不加。"""
    flagged = [r for r in rows if r.get("excluded")]
    if not flagged:
        return
    total = sum(r["excluded"] for r in flagged)
    which = "、".join(f"第 {r['line']} 列 {r['label']}（{r['excluded']}）" for r in flagged)
    line = len(rows) + 3
    ws.merge_cells(f"A{line}:{last_col}{line}")
    cell = ws.cell(line, 1, f"⚠ 「{EXCLUDED_SHEET}」有 {total} 個健保代碼，請確認是否排除。來自：{which}")
    internal_link(cell, EXCLUDED_SHEET)
    cell.fill, cell.font = REMINDER_FILL, REMINDER_FONT
    cell.alignment = Alignment(wrap_text=True, vertical="center")
    ws.row_dimensions[line].height = 30


EXCLUDED_PREFIX_COLUMNS = ["工作表", "查詢藥名", "查詢ATC", *WAY_COLUMNS, "排除原因"]


def excluded_table(excluded, nhi, dictionary, ingredients):
    frames = []
    for row, code, atcs, ways in excluded:
        part = build_rows({code: []}, nhi, dictionary, ingredients)
        words = "、".join(p.pattern.replace("\\", "") for p in name_patterns(row["aliases"]))
        prefix = [row["sheet"], row["label"], "、".join(sorted(atcs)), way_text(ways), only_secondary(ways),
                  f"名稱、成分都不含：{words}"]
        for col, value in reversed(list(zip(EXCLUDED_PREFIX_COLUMNS, prefix))):
            part.insert(0, col, value)
        frames.append(part)
    if not frames:
        return pd.DataFrame(columns=EXCLUDED_PREFIX_COLUMNS + BASE_COLUMNS), 0
    table = pd.concat(frames, ignore_index=True)
    count = max((len(f.columns) - len(BASE_COLUMNS) - len(EXCLUDED_PREFIX_COLUMNS)) // len(INGREDIENT_FIELDS)
                for f in frames)
    return table.reindex(columns=EXCLUDED_PREFIX_COLUMNS + BASE_COLUMNS + ingredient_columns(count)), count


# ---------- 案件藥物清單：說明頁（流程圖版，R16、R18、R19、R20） ----------

GUIDE_FONT = "Microsoft JhengHei"
CASE_GUIDE_NOTES = [
    ("一列", "一列是一個健保價格版本，同一個健保代碼可能有好幾列。算藥品數前先用「健保代碼」去除重複。"),
    ("健保迄日 2910-12-31", "目前仍有健保給付（健保原始值是 9991231）。"),
    ("藥價 0", "健保沒有給付。"),
    ("許可證註銷日期有值", "許可證已註銷；回溯舊年份的研究仍要保留。"),
    ("找到方式", "這個藥是因為哪個來源的 ATC 符合而被撈到：健保 ATC、FDA 主項（食藥署主要 ATC）、FDA 次項（食藥署次要 ATC），或直接指定的健保代碼。"),
    ("只由FDA次項找到 = Y", "多半是複方裡的其中一個成分（例：UFUR 含 tegafur＋uracil）。不需要時可篩選排除。"),
    ("許可證字號空白", "查不到許可證，例如專案進口藥；這些列沒有成分資料。"),
]
CASE_GUIDE_TERMS = [
    ("健保代碼", "健保藥品代碼，10 碼，統計部撈資料用這個。"),
    ("ATC 代碼", "WHO 的藥品分類代碼。寫越短範圍越大，例：C05 包含 C05 開頭的全部藥品。"),
    ("FDA 主項、次項", "FDA 給每張許可證標的 ATC；主項是主要成分，次項多為複方的其他成分。"),
    ("排除", "IFR 寫「排除 J01X」時，J01X 開頭的藥會從結果扣除。"),
]


def write_case_guide(ws, case, rows, results, as_of, who_version, input_name, maintain_name, removed_total):
    """說明頁：基本資料 → 流程圖（每步附本次結果）→ 本次結果 → 需確認／未採用 → 怎麼使用 → 名詞。"""
    from openpyxl.styles import Alignment as Al, Border as Bd, Font as Ft, PatternFill as Pf, Side as Sd
    from datetime import datetime

    def font(**k):
        return Ft(name=GUIDE_FONT, **k)
    thin = Sd(style="thin", color="9FB4E0")
    wrap = Al(wrap_text=True, vertical="top")
    center = Al(horizontal="center", vertical="center", wrap_text=True)
    for col, w in zip("ABCDEFGHIJ", [2, 24, 4, 24, 4, 24, 4, 24, 4, 24]):
        ws.column_dimensions[col].width = w
    ws.sheet_view.showGridLines = False

    def box(r1, r2, col, val, fill, fnt, al=wrap):
        ws.merge_cells(start_row=r1, end_row=r2, start_column=col, end_column=col)
        c = ws.cell(r1, col, val)
        c.fill, c.font, c.alignment = Pf("solid", fgColor=fill), fnt, al
        for r in range(r1, r2 + 1):
            ws.cell(r, col).border = Bd(left=thin, right=thin, top=thin if r == r1 else None,
                                        bottom=thin if r == r2 else None)

    def section(r, text):
        ws.cell(r, 2, text).font = font(bold=True, size=13, color="1F3864")

    def kv(r, k, v, fill="F4F6F8"):
        a = ws.cell(r, 2, k)
        a.font, a.fill, a.alignment = font(bold=True), Pf("solid", fgColor=fill), wrap
        ws.merge_cells(start_row=r, end_row=r, start_column=3, end_column=10)
        b = ws.cell(r, 3, v)
        b.font, b.alignment = font(), wrap

    items = [it for row in rows for it in row.get("items", [])]
    adopted = {c["code"] for row in rows for c in row["codes"]
               if c.get("include") == "Y" and c["kind"] != "排除" and ATC_PATTERN.match(c["code"])}
    pending = [(row, it) for row in rows for it in row.get("items", []) if it["status"] != "採用"]
    unadopted = [p for p in pending if p[1]["status"] == "未採用"]
    total_nhi = len({code for r in results for code in r["found"]})
    missing = sum(len(r["missing"]) for r in results)

    ws.cell(1, 2, f"{case}　藥品清單說明").font = font(bold=True, size=16)
    ws.cell(2, 2, "這一頁說明系統怎麼產生這份清單，以及使用時要注意的地方。").font = font(color="5F6B7A")

    section(4, "基本資料")
    info = [("案件編號", case), ("產生時間", datetime.now().strftime("%Y-%m-%d %H:%M")),
            ("輸入檔", input_name), ("藥物資料日期", f"{as_of}（健保、FDA 每日更新）" if as_of else "—"),
            ("WHO ATC 版本", who_version), ("解析規則版本", atc_rules.RULES_VERSION), ("維護檔", maintain_name)]
    for i, (k, v) in enumerate(info):
        kv(5 + i, k, v)

    r0 = 5 + len(info) + 1
    section(r0, "系統怎麼產生這份清單")
    steps = [
        ("① 讀取輸入", "讀取 IFR 或藥品清單；Word 的追蹤修訂會先全部接受。", f"本次：{len(rows)} 列"),
        ("② 拆出 ATC", "把每格的 ATC 拆開；看不懂的寫法列在下方「未採用」，不會直接丟掉。",
         f"採用 {len(adopted)} 個\n需確認 {len(pending) - len(unadopted)}・未採用 {len(unadopted)}"),
        ("③ 到藥物字典撈藥", "比對三個來源的 ATC：食藥署主要 ATC、健保 ATC、食藥署次要 ATC，任一符合就納入，含已註銷的藥；寫了「排除」的會扣掉。",
         f"本次：{total_nhi} 個健保代碼" + (f"\n排除扣除 {removed_total} 個" if removed_total else "")),
        ("④ 分工作表", "同一個類別（或細項）放同一張工作表。", f"本次：{len(results)} 張"),
        ("⑤ 檢查", "列出健保查不到藥的 ATC。", f"查無藥品的 ATC：{missing} 個" if missing else "本次：沒有問題"),
    ]
    for (t, d, res), col in zip(steps, [2, 4, 6, 8, 10]):
        box(r0 + 1, r0 + 1, col, t, "3B6FD8", font(bold=True, color="FFFFFF", size=12), center)
        box(r0 + 2, r0 + 4, col, d, "F2F6FF", font(size=10.5))
        box(r0 + 5, r0 + 6, col, res, "E3F4E8", font(bold=True, size=10.5, color="24693C"))
    for col in (3, 5, 7, 9):
        c = ws.cell(r0 + 1, col, "→")
        c.font, c.alignment = font(bold=True, size=16, color="4A5563"), center
    ws.row_dimensions[r0 + 1].height = 28
    for rr in range(r0 + 2, r0 + 5):
        ws.row_dimensions[rr].height = 26
    ws.cell(r0 + 7, 2, "藍色：系統步驟　綠色：本次結果").font = font(size=9.5, color="5F6B7A")

    r = r0 + 9
    section(r, "本次結果")
    hdr = ["工作表", "查詢的 ATC", "健保代碼數", "列數", "備註"]
    for i, h in enumerate(hdr):
        c = ws.cell(r + 1, 2 + i * 2, h)
        c.font, c.fill, c.alignment = font(bold=True, color="FFFFFF"), Pf("solid", fgColor="1F3864"), center
    r += 2
    for res in results:
        vals = [res["sheet"], "、".join(res["checked"])[:200], len(res["found"]), len(res["table"]), res["remark"] or "—"]
        for i, v in enumerate(vals):
            c = ws.cell(r, 2 + i * 2, v)
            c.font, c.alignment = font(), wrap
        r += 1

    r += 1
    section(r, "需確認與未採用的寫法")
    r += 1
    if not pending:
        ws.cell(r, 2, "全部寫法都看得懂，沒有需確認或未採用的項目。").font = font()
        r += 1
    for row, it in pending:
        kv(r, f"{it['status']}：{it['raw']}", f"{row['sheet']}（輸入檔第 {row['line']} 列）— {it['msg']}",
           fill="FFF1D6" if it["status"] == "需確認" else "FDE2DF")
        r += 1

    r += 1
    section(r, "怎麼使用這份檔案")
    for i, t in enumerate(["打開類別工作表，一列是一個健保價格版本。", "算藥品數前，先用「健保代碼」去除重複。",
                           "合併多張工作表時，同一個健保代碼只算一次。",
                           f"不要某個代碼時，打開維護檔把「是否納入清單」改成 N，再重新產生。"], 1):
        kv(r, f"步驟 {i}", t, fill="E8F0FF")
        r += 1

    r += 1
    section(r, "看到這些代表什麼")
    r += 1
    for k, v in CASE_GUIDE_NOTES:
        kv(r, k, v, fill="FFF6E8")
        r += 1
    r += 1
    section(r, "名詞")
    r += 1
    for k, v in CASE_GUIDE_TERMS:
        kv(r, k, v)
        r += 1
    ws.page_setup.orientation = "landscape"


def run_case_list(args):
    """案件藥物清單流程：讀輸入檔 → 解析 ATC（atc_rules）→ 維護檔 → 撈取（扣除排除）→ 匯出。"""
    path = args.keyword_file.resolve()
    case = ask_case_number(args.case)

    print("載入藥品資料…")
    nhi, dictionary, atc_names, who_substances, as_of, who_version, who_codes = load_data()
    print(f"WHO ATC：{who_version}")
    known = known_atc_codes(dictionary, who_codes)
    rows = read_case_list(path, known)
    if not rows:
        sys.exit("輸入檔沒有資料列。")
    print(f"案件藥物清單：{len(rows)} 列，{sum(len(r['codes']) for r in rows)} 個 ATC 代碼，"
          f"{len({r['sheet'] for r in rows})} 張工作表")
    ingredients = load_fda_ingredients()

    maintain_path = path.with_name(path.stem + MAINTAIN_SUFFIX)
    kept = read_maintenance(maintain_path)
    table = build_maintenance(rows, kept, dictionary, who_codes, atc_names)
    print(f"維護檔：沿用 {sum(1 for k in kept)} 筆既有設定；"
          f"不納入 {int((table['是否納入清單'] == 'N').sum())} 個代碼；"
          f"{int((table['檢查訊息'] != '').sum())} 個代碼有檢查訊息")
    try:
        write_maintenance(maintain_path, table)
        print(f"已更新維護檔：{maintain_path}")
    except PermissionError:
        print(f"警告：無法寫入 {maintain_path.name}（可能在 Excel 開啟中）。本次仍依讀到的設定撈取。")

    index = atc_drug_index(dictionary)
    results, excluded = run_case_search(rows, nhi, dictionary, ingredients, index)
    removed_total = sum(r.get("removed", 0) for r in rows)
    for r in results:
        print(f"  {r['sheet']}：{len(r['found'])} 個健保代碼，{len(r['table'])} 列"
              + (f"，{r['remark']}" if r["remark"] else ""))

    out_dir = args.out or path.parent
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{case}_藥品清單_{date.today():%Y%m%d}.xlsx"

    with pd.ExcelWriter(out_path, engine="openpyxl", date_format="yyyy-mm-dd") as writer:
        for r in results:
            widths = CASE_PREFIX_WIDTHS + BASE_WIDTHS + [w for _ in range(r["ingredient_count"]) for _, w in INGREDIENT_FIELDS]
            write_result_sheet(writer, r["sheet"], r["table"], widths)
        if excluded:
            ex_table, ex_count = excluded_table(excluded, nhi, dictionary, ingredients)
            write_result_sheet(writer, EXCLUDED_SHEET, ex_table,
                               [18, 20, 14, 22, 10, 30] + BASE_WIDTHS
                               + [w for _ in range(ex_count) for _, w in INGREDIENT_FIELDS])
        guide = writer.book.create_sheet(GUIDE_SHEET, 0)
        write_case_guide(guide, case, rows, results, as_of, who_version,
                         getattr(args, "source_name", "") or path.name, maintain_path.name, removed_total)
        directory = writer.book.create_sheet(DIRECTORY_SHEET, 0)
        write_directory(directory, rows)
        writer.book.active = 0
        directory.sheet_view.tabSelected = True
        guide.sheet_view.tabSelected = False

    if removed_total:
        print(f"排除扣除：{removed_total} 個健保代碼")
    print(f"已匯出：{out_path}")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("keyword_file", type=Path, help="關鍵字檔：.txt、.csv 或 .xlsx")
    parser.add_argument("--case", help="案件編號。沒有指定時會詢問")
    parser.add_argument("--out", type=Path, help="輸出資料夾。預設為關鍵字檔所在資料夾")
    parser.add_argument("--update", action="store_true", help="不管 7 天規則，立即更新資料來源")
    parser.add_argument("--no-update", action="store_true", help="只連線測試，不更新資料來源")
    args = parser.parse_args()

    check_on_start(force=args.update, skip=args.no_update)

    if is_case_list(args.keyword_file):
        return run_case_list(args)

    keywords = read_keywords(args.keyword_file)
    if not keywords:
        sys.exit("關鍵字檔沒有關鍵字。")
    print(f"讀到 {len(keywords)} 個關鍵字：{', '.join(keywords)}")
    case = ask_case_number(args.case)

    out_dir = args.out or args.keyword_file.resolve().parent
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"{case}_藥品清單_{date.today():%Y%m%d}.xlsx"

    print("載入藥品資料…")
    nhi, dictionary, atc_names, who_substances, as_of, who_version, _ = load_data()
    print(f"WHO ATC：{who_version}，{len(who_substances)} 個成分")
    ingredients = load_fda_ingredients()
    print(f"FDA 43：{len(ingredients)} 張許可證的成分")

    index = atc_drug_index(dictionary)
    results, used = [], {GUIDE_SHEET.lower()}
    for keyword in keywords:
        kind, found, atc_hits, rx = search(keyword, nhi, dictionary, who_substances)
        table = build_rows(found, nhi, dictionary, ingredients)
        if len(table) > EXCEL_MAX_ROWS:
            sys.exit(f"「{keyword}」有 {len(table)} 列，超過 Excel 上限。請改用更精確的關鍵字。")
        checked = checked_atc_codes(kind, keyword, atc_hits, who_substances)
        missing = [c for c in checked if not has_drugs(c, index)]
        if kind == "成分" and not atc_hits:
            remark = "WHO ATC 沒有此成分。只由健保成分欄比對。" if found else "查無資料。"
        else:
            remark = "" if found else "查無資料。"
        results.append({
            "keyword": keyword, "kind": kind, "sheet": sheet_name(keyword, used), "table": table,
            "found": found, "checked": checked, "missing": missing, "remark": remark,
            "only_ingredient": sum(1 for ways in found.values() if ways == ONLY_INGREDIENT),
            "ingredient_count": (len(table.columns) - len(BASE_COLUMNS)) // len(INGREDIENT_FIELDS),
        })
        print(f"  {keyword}（{kind}）：{len(found)} 個健保代碼，{len(table)} 列，"
              f"{len(missing)}/{len(checked)} 個 ATC 代碼健保沒有藥品")

    overlap = atc_overlap(results, atc_names)
    with pd.ExcelWriter(out_path, engine="openpyxl", date_format="yyyy-mm-dd") as writer:
        for r in results:
            name, table = r["sheet"], r["table"]
            table.to_excel(writer, sheet_name=name, index=False)
            ws = writer.sheets[name]
            ws.sheet_view.tabSelected = False
            widths = BASE_WIDTHS + [w for _ in range(r["ingredient_count"]) for _, w in INGREDIENT_FIELDS]
            format_sheet(ws, widths)
            ws.freeze_panes = "C2"
            for col_idx, col in enumerate(table.columns, 1):
                if col in DATE_COLUMNS:
                    for (cell,) in ws.iter_rows(min_row=2, min_col=col_idx, max_col=col_idx):
                        cell.number_format = "yyyy-mm-dd"

        guide = writer.book.create_sheet(GUIDE_SHEET, 0)
        write_guide(guide, case, keywords, results, overlap, atc_names, as_of, who_version)
        writer.book.active = 0
        guide.sheet_view.tabSelected = True

    print(f"已匯出：{out_path}")


if __name__ == "__main__":
    main()
