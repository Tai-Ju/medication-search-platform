"""用藥查詢平台呼叫：產生「案號_藥品清單_YYYYMMDD.xlsx」，或先回傳解析預覽給 CM 確認。

輸入（R06）：
  .docx           IFR：讀表頭有 ATC 的藥品表與內文（先接受全部修訂）
  .doc            舊版 Word：先用 LibreOffice 轉成 .docx
  .xlsx           案件藥物清單（匯入範例格式，或舊格式「類別或名稱／現行 ATC code」）
  .xls            舊版 Excel：先用 LibreOffice 轉成 .xlsx
  .csv            有表頭（英文名稱、ATC code…）時當清單；沒有時逐行讀
  .txt／貼上文字  逐行讀：「類別: 代碼」「類別<Tab>代碼」或只有代碼
  .pdf            文字型 PDF：逐行找 ATC 代碼（掃描檔讀不到）
  .json           確認畫面送回的列（R17）

用法：
  python case_export.py --input 檔案 --out 輸出資料夾 [--case 案號]            產生 zip 用的三個檔
  python case_export.py --input 檔案 --out 輸出資料夾 --preview                 只解析，回傳預覽 JSON
最後一行印出 JSON：{"ok": true, ...}
"""
import argparse
import csv
import io
import json
import re
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
DICT_DIR = (HERE / ".." / ".." / ".." / ".." / "藥物字典").resolve()
INPUT_COLUMNS = ["類別", "英文名稱", "ATC code", "健保代碼", "備註", "工作表名稱"]


def fail(message):
    print(json.dumps({"ok": False, "message": message}, ensure_ascii=False))
    sys.exit(1)


def soffice_convert(src, fmt, out_dir):
    exe = shutil.which("soffice") or shutil.which("libreoffice")
    if not exe:
        for cand in (r"C:\Program Files\LibreOffice\program\soffice.exe",
                     r"C:\Program Files (x86)\LibreOffice\program\soffice.exe"):
            if Path(cand).exists():
                exe = cand
                break
    if not exe:
        fail(f"這台主機沒有安裝 LibreOffice，無法轉換 {src.suffix}。請另存為 .docx 或 .xlsx 再上傳。")
    subprocess.run([exe, "--headless", "--convert-to", fmt, "--outdir", str(out_dir), str(src)],
                   check=False, capture_output=True, timeout=120)
    out = out_dir / f"{src.stem}.{fmt}"
    if not out.exists():
        fail(f"{src.name} 轉檔失敗，請另存為 .{fmt} 再上傳。")
    return out


def read_text_file(path):
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "cp950", "big5", "utf-16"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    fail(f"無法判斷 {path.name} 的編碼，請另存為 UTF-8。")


def pdf_text(path):
    exe = shutil.which("pdftotext")
    if exe:
        r = subprocess.run([exe, "-layout", str(path), "-"], capture_output=True, timeout=120)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.decode("utf-8", "ignore")
    for mod in ("pdfplumber", "pypdf"):
        try:
            if mod == "pdfplumber":
                import pdfplumber
                with pdfplumber.open(str(path)) as pdf:
                    return "\n".join((p.extract_text() or "") for p in pdf.pages)
            from pypdf import PdfReader
            return "\n".join((p.extract_text() or "") for p in PdfReader(str(path)).pages)
        except ImportError:
            continue
    fail("無法讀取 PDF：主機沒有 pdftotext、pdfplumber 或 pypdf。請改用 Word 檔。")


KEEP_WORDS = ("排除", "除外", "不含", "不包括", "舊版", "except", "excluding", "excl", "excl.", "!", "~", "～", "到", "至")


def clean_codes(text):
    """一行文字只留下代碼相關的部分（PDF、TXT 常把劑量、說明寫在同一行）。"""
    import atc_rules
    text = atc_rules.normalize(text)
    text = re.sub(r"(?<![A-Za-z0-9])\d+(?:\.\d+)?\s*(?:mg|g|mcg|μg|ug|ml|mL|IU|U|%|tab|cap)(?![A-Za-z0-9])", " ", text, flags=re.I)
    keep = []
    for tok in re.split(r"\s+", text):
        if not tok:
            continue
        if re.search(r"[A-Za-z]\d{2}\.", tok):  # ICD-10（G40.1、I44.x）不是 ATC，ATC 沒有小數點
            continue
        if re.fullmatch(r"[A-Z]{2,4}\d{6}", tok):  # 案件編號（CASE003）
            continue
        if re.search(r"[A-Za-z][0-9OIS]{2}", tok) and re.search(r"\d", tok):
            keep.append(tok)
        elif tok.lower() in KEEP_WORDS or tok.startswith(("排除", "除外", "不含", "舊版")):
            keep.append(tok)
    return " ".join(keep)


def rows_from_text(text, source):
    """逐行讀文字：「類別: 代碼」「類別<Tab>代碼」或整行代碼。沒有 ATC 的行略過。"""
    import atc_rules
    rows = []
    for line in text.splitlines():
        line = atc_rules.normalize(line)
        if not line:
            continue
        m = re.match(r"^(.*?[^\s:：\t])\s*(?:[:：]|\t)\s*(.+)$", line)
        # 有「類別: 代碼」時，代碼打錯字（NO3AX09）也留下來，交給確認畫面標「需確認」
        typo = bool(m and re.search(r"\b[A-Z][0-9OIS]{2}[A-Z0-9]{0,4}\b", m.group(2).upper()))
        if not atc_rules.looks_like_atc_text(line.upper()) and not typo:
            continue
        if m and not atc_rules.looks_like_atc_text(m.group(1).upper()):
            name, codes = m.group(1).strip(), m.group(2)
        else:
            head = re.split(r"(?<![A-Za-z0-9])[A-Za-z]\d{2}", line)[0].strip(" -—:：(（")
            name, codes = head, line[len(head):] if head and line.startswith(head) else line
        codes = clean_codes(codes)
        if not codes:
            continue
        rows.append({"類別": name, "英文名稱": name or "（未命名）", "ATC code": codes.strip(),
                     "健保代碼": "", "備註": source, "工作表名稱": (name or "清單")[:31]})
    return rows


def write_input(rows, path):
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.title = "藥品清單"
    ws.append(INPUT_COLUMNS)
    for r in rows:
        ws.append([r.get(k, "") for k in INPUT_COLUMNS])
    wb.save(path)
    return path


def to_case_list(src, out_dir, case):
    """任何支援的輸入 → 案件藥物清單 .xlsx。回傳 (案號, xlsx 路徑)。"""
    import search_medication as sm
    suffix = src.suffix.lower()
    if suffix == ".doc":
        src, suffix = soffice_convert(src, "docx", out_dir), ".docx"
    if suffix == ".xls":
        src, suffix = soffice_convert(src, "xlsx", out_dir), ".xlsx"
    rows = None
    if suffix == ".docx":
        import ifr_extract
        found_case, _title, tables = ifr_extract.extract(src)
        rows = [r for t in tables for r in t["rows"]]
        if not rows:
            fail("IFR 裡找不到 ATC 代碼（表頭有 ATC 的表格，或內文寫「ATC code: …」）。")
        case = case or found_case
    elif suffix == ".json":
        rows = json.loads(read_text_file(src))
    elif suffix == ".csv":
        text = read_text_file(src)
        table = list(csv.reader(io.StringIO(text)))
        keys = {sm.header_key(h) for h in (table[0] if table else [])}
        if table and {"英文名稱", "atccode"} <= keys or {"類別或名稱", "現行atccode"} <= keys:
            import pandas as pd
            df = pd.read_csv(io.StringIO(text), dtype=str).fillna("")
            path = out_dir / f"{case or 'upload'}_csv.xlsx"
            df.to_excel(path, index=False)
            src, suffix = path, ".xlsx"
        else:
            rows = rows_from_text(text, f"CSV：{src.name}")
    elif suffix in (".txt", ".text"):
        rows = rows_from_text(read_text_file(src), "貼上文字" if src.stem.startswith("paste") else f"TXT：{src.name}")
    elif suffix == ".pdf":
        rows = rows_from_text(pdf_text(src), f"PDF：{src.name}")
    if rows is not None:
        if not rows:
            fail("找不到 ATC 代碼。每行請寫成「類別: 代碼」或直接貼代碼。")
        case = case or "案件"
        path = out_dir / f"{case}_medication.xlsx"
        write_input(rows, path)
        return case, path
    if suffix != ".xlsx":
        fail("只收 .docx、.doc、.xlsx、.xls、.csv、.txt、.pdf，或貼上文字。")
    case = case or "案件"
    path = out_dir / f"{case}_medication.xlsx"
    if src.resolve() != path.resolve():
        path.write_bytes(src.read_bytes())
    if not sm.is_case_list(path):
        fail("Excel 第一列要有「英文名稱」「ATC code」（匯入範例格式），或舊格式「類別或名稱」「現行 ATC code」。")
    return case, path


def preview(case, input_path):
    """解析預覽（R17、R18）：每列的原文、系統解讀、狀態與健保藥品數。"""
    import search_medication as sm
    _nhi, dictionary, atc_names, _ws, as_of, who_version, who_codes = sm.load_data()
    known = sm.known_atc_codes(dictionary, who_codes)
    rows = sm.read_case_list(input_path, known)
    counts = {}

    def count(code):
        if code not in counts:
            found = sm.codes_by_atc_prefixes([code], dictionary) if sm.ATC_PATTERN.match(code) else {}
            only_sec = sum(1 for ways in found.values() if set(ways) == {"FDA次項"})
            counts[code] = (len(found), only_sec)
        return counts[code]
    out = []
    for r in rows:
        items = []
        for it in r["items"]:
            codes = [{"code": c, "name": atc_names.get(c, ""), "n": count(c)[0], "sec": count(c)[1]} for c in it["codes"]]
            items.append({"raw": it["raw"], "kind": it["kind"], "status": it["status"], "msg": it["msg"],
                          "role": it["role"], "code": it["code"], "codes": codes})
        out.append({"line": r["line"], "category": r["category"], "name": r["name_en"] or r["name_zh"],
                    "sheet": r["sheet"], "note": r["note"], "raw": r.get("atc_text", ""),
                    "nhi_codes": r.get("nhi_codes", []), "items": items})
    return {"ok": True, "case": case, "rows": out, "as_of": as_of, "who_version": who_version}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, type=Path)
    parser.add_argument("--case", default="")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--name", default="", help="原始檔名（寫進說明頁）")
    parser.add_argument("--preview", action="store_true")
    args = parser.parse_args()

    if not (DICT_DIR / "search_medication.py").exists():
        fail(f"找不到藥物字典：{DICT_DIR}")
    sys.path.insert(0, str(DICT_DIR))
    sys.path.insert(0, str(HERE))
    out_dir = args.out.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    case, input_path = to_case_list(args.input.resolve(), out_dir, args.case.strip())

    if args.preview:
        print(json.dumps(preview(case, input_path), ensure_ascii=False))
        return

    import search_medication as sm
    try:
        import update_sources
        update_sources.ensure_build_outputs(update_sources.RAW, True)
    except Exception as exc:  # noqa: BLE001
        print(f"警告：字典表檢查失敗（{exc}），改用現有字典表。")
    try:
        sm.run_case_list(SimpleNamespace(keyword_file=input_path, case=case, out=out_dir, update=False,
                                         no_update=True, source_name=args.name or args.input.name))
    except SystemExit as exc:
        fail(str(exc.code or "藥物字典執行中斷。"))
    out_path = out_dir / f"{case}_藥品清單_{date.today():%Y%m%d}.xlsx"
    if not out_path.exists():
        fail("藥物字典執行完畢，但找不到輸出檔。")
    print(json.dumps({
        "ok": True, "case": case, "out": str(out_path), "medication": str(input_path),
        "maintenance": str(input_path.with_name(input_path.stem + sm.MAINTAIN_SUFFIX)),
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
