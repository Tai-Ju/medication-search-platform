"""爬取 WHO ATC/DDD Index（https://atcddd.fhi.no/atc_ddd_index/），輸出 Excel。

執行：
  python who_atc_scraper.py           # WHO 有新版才爬取
  python who_atc_scraper.py --force   # 不管版本，直接爬取
  python who_atc_scraper.py --delay 2 5   # 每頁之間隨機等待 2–5 秒（預設 1–3 秒）

輸出：who_atc/atc_ddd_index_<WHO更新日>_<爬取時間UTC>.xlsx
  欄位：ATC代碼、藥品/類別名稱、層級、上層代碼、DDD、單位、給藥途徑、備註
  search_medication.py 讀取檔名最新的一份。

由 medication_mapping/backend/atc_scraper.py 改寫（原專案不修改）：
  - 只用 Python 內建套件（urllib、html.parser），不需要 requests、beautifulsoup4、資料庫。
  - 同一成分有多種給藥途徑時，WHO 把其他途徑放在下一列（代碼欄空白）。原程式只留第一種。
    本程式全部保留，以 " | " 串接。例：paracetamol 的 DDD「3 | 3 | 3」、單位「g | g | g」、給藥途徑「O | P | R」。
  - 單頁失敗時重試 3 次。

爬取方式：從首頁往下逐層爬（第 1→4 層的連結），在第 4 層頁面的表格取第 5 層（成分）與 DDD。
約 1,300 頁。每頁之間隨機等待 1–3 秒（模擬人逐頁點閱），全部約需 30–50 分鐘。
"""
import argparse
import random
import re
import sys
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

from update_sources import open_url

HERE = Path(__file__).resolve().parent
OUT_DIR = HERE / "who_atc"
FILE_GLOB = "atc_ddd_index_*.xlsx"
BASE_URL = "https://atcddd.fhi.no/atc_ddd_index/"
DELAY_RANGE = (1.0, 3.0)  # 每頁之間隨機等待的秒數（模擬人逐頁點閱，也減輕 WHO 網站負擔）
RETRIES = 3
TIMEOUT = 30
HEADERS = ["ATC代碼", "藥品/類別名稱", "層級", "上層代碼", "DDD", "單位", "給藥途徑", "備註"]
CHILD_LENGTH = {0: 1, 1: 3, 3: 4, 4: 5}  # 上層代碼長度 → 下層代碼長度。第 4 層（5 碼）頁面不在表內，改讀表格
LEAF_PATTERN = re.compile(r"^[A-Z]\d{2}[A-Z]{2}\d{2}$")
LINK_PATTERN = re.compile(r"[?&]code=([A-Z][A-Z0-9]*)")
LEVEL_BY_LENGTH = {1: 1, 3: 2, 4: 3, 5: 4, 7: 5}


class PageParser(HTMLParser):
    """收集頁面上的連結（代碼、文字）與表格列（每格文字）。"""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links, self.rows = [], []
        self._href, self._link_text = None, []
        self._row, self._cell = None, None

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self._href, self._link_text = dict(attrs).get("href", ""), []
        elif tag == "tr":
            self._row = []
        elif tag == "td" and self._row is not None:
            self._cell = []

    def handle_endtag(self, tag):
        if tag == "a" and self._href is not None:
            self.links.append((self._href, "".join(self._link_text).strip()))
            self._href = None
        elif tag == "td" and self._cell is not None:
            self._row.append("".join(self._cell).strip())
            self._cell = None
        elif tag == "tr" and self._row is not None:
            self.rows.append(self._row)
            self._row = None

    def handle_data(self, data):
        if self._href is not None:
            self._link_text.append(data)
        if self._cell is not None:
            self._cell.append(data)


def fetch(params=""):
    """取得頁面 HTML。網站編碼是 ISO-8859-1。失敗時重試。"""
    url = BASE_URL + params
    for attempt in range(1, RETRIES + 1):
        time.sleep(random.uniform(*DELAY_RANGE))
        try:
            with open_url(url, TIMEOUT) as response:
                charset = response.headers.get_content_charset() or "iso-8859-1"
                return response.read().decode(charset, errors="replace")
        except Exception as exc:  # noqa: BLE001
            if attempt == RETRIES:
                raise RuntimeError(f"{url} 失敗 {RETRIES} 次：{exc}") from exc
            time.sleep(5 * attempt)


def online_date():
    """WHO 首頁的「Last updated: YYYY-MM-DD」。"""
    match = re.search(r"Last updated:\s*(\d{4}-\d{2}-\d{2})", fetch())
    if not match:
        raise RuntimeError("WHO 首頁找不到 Last updated 日期。網頁格式可能已改變。")
    return match.group(1)


def record(code, name, parent, ddd="", unit="", route="", note=""):
    return {"ATC代碼": code, "藥品/類別名稱": name, "層級": LEVEL_BY_LENGTH[len(code)], "上層代碼": parent or "",
            "DDD": ddd, "單位": unit, "給藥途徑": route, "備註": note}


def scrape_page(code):
    """回傳此頁的下層代碼。第 4 層頁面回傳第 5 層成分（含 DDD）。"""
    parser = PageParser()
    parser.feed(fetch(f"?code={code}&showdescription=no" if code else ""))
    child_length = CHILD_LENGTH.get(len(code) if code else 0)

    if child_length:
        children, seen = [], set()
        for href, text in parser.links:
            match = LINK_PATTERN.search(href)
            if not match:
                continue
            child = match.group(1)
            if len(child) == child_length and child.startswith(code or "") and child not in seen:
                seen.add(child)
                children.append(record(child, text, code))
        return children

    leaves = []
    for cells in parser.rows:
        cells = (cells + [""] * 6)[:6]
        if LEAF_PATTERN.match(cells[0]):
            leaves.append(record(cells[0], cells[1], code, *cells[2:6]))
        elif not cells[0] and not cells[1] and leaves and any(cells[2:6]):
            # 同一成分的其他給藥途徑
            last = leaves[-1]
            for field, value in zip(["DDD", "單位", "給藥途徑", "備註"], cells[2:6]):
                last[field] = f"{last[field]} | {value}"
    return leaves


def scrape_all():
    """從首頁往下逐層爬取。回傳依 ATC 代碼排序的紀錄。"""
    records, queue, pages = [], [None], 0
    while queue:
        code = queue.pop(0)
        pages += 1
        for item in scrape_page(code):
            records.append(item)
            if item["層級"] < 5:
                queue.append(item["ATC代碼"])
        if pages % 50 == 0:
            print(f"  已爬 {pages} 頁，{len(records)} 筆，待爬 {len(queue)} 頁", flush=True)
    for item in records:  # 沒有多途徑時，把「 | 」串接後全空的欄位清掉
        for field in ("DDD", "單位", "給藥途徑", "備註"):
            if not item[field].replace("|", "").strip():
                item[field] = ""
    return sorted(records, key=lambda r: r["ATC代碼"])


def save_excel(records, who_date):
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "ATC_DDD_Index"
    ws.append(HEADERS)
    for cell in ws[1]:
        cell.font, cell.fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="203864")
    for item in records:
        ws.append([item[h] for h in HEADERS])
        if item["層級"] > 1:
            ws.cell(ws.max_row, 2).alignment = Alignment(indent=item["層級"] - 1)
    for col, width in zip("ABCDEFGH", [12, 55, 6, 12, 14, 12, 12, 20]):
        ws.column_dimensions[col].width = width
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = ws.dimensions

    OUT_DIR.mkdir(exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = OUT_DIR / f"atc_ddd_index_{who_date}_{stamp}.xlsx"
    wb.save(path)
    return path


def local_date():
    """本機最新一份的 WHO 更新日（取自檔名）。沒有檔案時回傳 None。"""
    files = sorted(OUT_DIR.glob(FILE_GLOB), key=lambda p: p.name)
    return files[-1].stem.split("_")[3] if files else None


def main():
    global DELAY_RANGE
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--force", action="store_true", help="不管版本，直接爬取")
    parser.add_argument("--delay", type=float, nargs=2, metavar=("最短", "最長"), default=DELAY_RANGE,
                        help=f"每頁之間隨機等待的秒數。預設 {DELAY_RANGE[0]:g} {DELAY_RANGE[1]:g}")
    args = parser.parse_args()
    DELAY_RANGE = tuple(sorted(args.delay))

    who_date, mine = online_date(), local_date()
    print(f"WHO 更新日：{who_date}；本機：{mine or '沒有檔案'}")
    if mine and who_date <= mine and not args.force:
        print("已是最新，不爬取。要重爬請加 --force。")
        return
    print(f"開始爬取（每頁間隔 {DELAY_RANGE[0]:g}–{DELAY_RANGE[1]:g} 秒，約 1,300 頁）…")
    started = time.time()
    try:
        records = scrape_all()
    except RuntimeError as exc:
        sys.exit(f"爬取中斷：{exc}。沒有產生檔案。")
    counts = {level: sum(1 for r in records if r["層級"] == level) for level in range(1, 6)}
    multi = sum(1 for r in records if " | " in r["給藥途徑"])
    path = save_excel(records, who_date)
    print(f"完成：{len(records)} 筆（各層 {counts}），多種給藥途徑 {multi} 個，"
          f"耗時 {(time.time() - started) / 60:.1f} 分鐘")
    print(f"已輸出：{path}")


if __name__ == "__main__":
    main()
