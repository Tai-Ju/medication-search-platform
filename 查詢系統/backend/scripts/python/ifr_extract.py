"""從 IFR（Word 檔）找出藥品，轉成「案件藥物清單」的列（匯入範例格式）。

規則：
  - 讀取前先在記憶體中「接受全部修訂」（R21）：刪除的文字拿掉、新增的文字保留。原始檔不會被修改。
  - 藥品表：表頭任一欄含「ATC」的表格。其他表格（ICD、檢驗碼、院碼）不讀，避免 E11、I48 這類 ICD 碼被誤認。
  - ATC 原文整格保留，交給 atc_rules 解析（範圍、排除、中間 *、xx、舊版碼、括號註記都在那裡處理）。
  - 大類與細項（R15）：依 Word 的粗體、縮排判斷；同一列沒有 ATC 的是大類。
      上下結構（大類列＋藥品列）：每個藥品一張工作表，名稱「大類_藥名」。
      左右結構（類別｜ATC codes）：每個類別一張工作表。
  - 內文（R08）：段落中寫「ATC code: J01」的也會抓出；表格已有的代碼不重複列。
輸出欄位：類別、英文名稱、ATC code、健保代碼、備註、工作表名稱。
"""
import re
import sys
from pathlib import Path

import docx
from docx.table import Table

HERE = Path(__file__).resolve().parent
for cand in (HERE / ".." / ".." / ".." / ".." / "藥物字典", HERE):
    if (cand / "atc_rules.py").exists():
        sys.path.insert(0, str(cand.resolve()))
        break
import atc_rules  # noqa: E402

CASE_PATTERN = re.compile(r"(?<![A-Za-z0-9])([A-Z]{2,4}\d{6})(?![0-9])")
BULLET = re.compile(r"^[●•▪◆■\-–\*\d\.\)、\s]+")
PARA_ATC = re.compile(r"ATC\s*codes?\s*[:：]?\s*([^)）。；;]*)", re.I)
CLASS_HEADERS = ["drug class", "中文藥物分類", "english variable", "藥物分類", "類別", "分類", "class"]
DRUG_HEADERS = ["medication", "藥名", "english", "generic", "英文", "中文名稱", "中文"]
INPUT_COLUMNS = ["類別", "英文名稱", "ATC code", "健保代碼", "備註", "工作表名稱"]

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def _w(tag):
    return f"{{{W_NS}}}{tag}"


def accept_revisions(document):
    """接受全部追蹤修訂（只改記憶體中的內容，不動原始檔），回傳處理的修訂數。

    python-docx 讀文字時會跳過 w:ins 裡的內容，不先處理的話，用追蹤修訂新增的藥品表會整張讀不到。
    """
    body = document.element.body
    count = 0
    for tr in list(body.iter(_w("tr"))):
        trpr = tr.find(_w("trPr"))
        if trpr is not None and trpr.find(_w("del")) is not None and tr.getparent() is not None:
            tr.getparent().remove(tr)
            count += 1
    for tag in ("del", "moveFrom"):
        for el in list(body.iter(_w(tag))):
            if el.getparent() is not None:
                el.getparent().remove(el)
                count += 1
    for tag in ("ins", "moveTo"):
        for el in list(body.iter(_w(tag))):
            parent = el.getparent()
            if parent is None:
                continue
            idx = parent.index(el)
            for child in list(el):
                parent.insert(idx, child)
                idx += 1
            parent.remove(el)
            count += 1
    return count


def clean(text):
    return re.sub(r"\s+", " ", (text or "").replace("\xa0", " ")).strip()


def cell_level(cell):
    """0 = 頂層（粗體或沒有縮排），1 = 子項（有縮排且不是粗體）。"""
    tc = cell._tc
    p = tc.find(_w("p"))
    ind = p.find(f"{_w('pPr')}/{_w('ind')}") if p is not None else None
    indent = 0
    if ind is not None:
        for k in ("left", "start", "firstLine"):
            v = ind.get(_w(k))
            if v and v.lstrip("-").isdigit():
                indent = max(indent, int(v))
    bold = any(r.find(f"{_w('rPr')}/{_w('b')}") is not None for r in tc.iter(_w("r")))
    return 1 if indent > 0 and not bold else 0


def _col(headers, keys, skip=()):
    for key in keys:
        for i, h in enumerate(headers):
            if i not in skip and key in h.lower():
                return i
    return None


def _short_title(paragraphs):
    """表格前最近一段可當類別的文字：短、不是句子。"""
    for text in reversed(paragraphs):
        t = BULLET.sub("", text).strip().rstrip("：:").strip()
        if not t or len(t) > 40:
            continue
        if "：" in t or ":" in t:
            tail = re.split(r"[：:]", t)[-1].strip()
            if tail and len(tail) <= 20 and not any(p in tail for p in "。？?"):
                return tail
            continue
        if any(p in t for p in "。？?") and len(t) > 12:
            continue
        return t
    return ""


def iter_blocks(document):
    for el in document.element.body.iterchildren():
        tag = el.tag.rsplit("}", 1)[-1]
        if tag == "p":
            yield "p", clean("".join(x.text or "" for x in el.iter() if x.tag.endswith("}t")))
        elif tag == "tbl":
            yield "t", Table(el, document)


def case_number(path, document=None):
    m = CASE_PATTERN.search(Path(path).stem)
    if m:
        return m.group(1)
    if document is not None:
        for p in document.paragraphs[:40]:
            if "case" in p.text.lower():
                m = CASE_PATTERN.search(p.text)
                if m:
                    return m.group(1)
    return ""


def _codes_of(text):
    return {c for it in atc_rules.parse_cell(text)["items"] for c in it["codes"]}


def short_name(text, limit=16):
    """工作表名稱用的短名：有括號縮寫（例：SCB-AEDs）就用縮寫；太長時取第一個字（夠長）或截斷。"""
    text = clean(text)
    m = re.search(r"[(（]([^()（）]{2,15})[)）]\s*$", text)
    head = re.sub(r"\s*[(（].*$", "", text).strip() or text
    if len(head) <= limit:
        return head
    if m:
        return m.group(1).strip()
    first = re.split(r"[\s/]+", head)[0]
    return first if len(first) >= 6 else head[:limit].strip()


def unique_sheet(name, used):
    base = re.sub(r'[\[\]:*?/\\]', "_", name)[:31] or "工作表"
    out, i = base, 2
    while out.lower() in used:
        tail = f"_{i}"
        out, i = base[:31 - len(tail)] + tail, i + 1
    used.add(out.lower())
    return out


def table_rows(table, heading, table_no):
    rows = table.rows
    grid = [[clean(c.text) for c in r.cells] for r in rows]
    header = grid[0]
    atc_cols = [i for i, h in enumerate(header) if "atc" in h.lower()]
    if not atc_cols:
        return []
    class_col = _col(header, CLASS_HEADERS, atc_cols)
    drug_col = _col(header, DRUG_HEADERS, atc_cols + ([class_col] if class_col is not None else []))
    name_col = class_col if class_col is not None else drug_col
    if name_col is None:
        name_col = next(i for i in range(len(header)) if i not in atc_cols)
    nhi_col = next((i for i, h in enumerate(header) if "健保" in h and "碼" in h), None)
    extra_cols = [i for i in range(len(header)) if i not in atc_cols and i not in (name_col, nhi_col, class_col, drug_col)]

    body = list(zip(rows[1:], grid[1:]))
    levels = [cell_level(r.cells[name_col]) if name_col < len(r.cells) else 0 for r, _ in body]
    by_format = any(levels) and not all(levels)
    out, group, group_tops = [], "", []
    for idx, (_r, cells) in enumerate(body):
        get = lambda i: cells[i] if i is not None and i < len(cells) else ""  # noqa: E731
        atc = "；".join(dict.fromkeys(get(i) for i in atc_cols if get(i)))
        name = get(name_col) or get(drug_col)
        if by_format:
            if levels[idx] == 0:
                group = name
                if not atc:
                    continue
                nxt_child = idx + 1 < len(levels) and levels[idx + 1] == 1
                row_group = name if nxt_child else ""
            else:
                row_group = group
                if not atc:
                    continue
        else:
            if not atc:
                if name:
                    group, group_tops = name, []
                continue
            mine = _codes_of(atc)
            if group_tops and mine and not all(any(m.startswith(t) for t in group_tops) for m in mine):
                group, group_tops = "", []
            tops = [c for c in mine if len(c) <= 4]
            if idx + 1 < len(body):
                nxt = _codes_of("；".join(body[idx + 1][1][i] for i in atc_cols if i < len(body[idx + 1][1])))
                if tops and nxt and all(any(n.startswith(t) and n != t for t in tops) for n in nxt):
                    group, group_tops = name, tops
            row_group = group
        note = "；".join(f"{header[i]}：{get(i)}" for i in extra_cols if get(i) and header[i])
        if class_col is not None and drug_col is None:          # 左右結構：類別｜ATC codes
            category, english, sheet = name, name, name
        else:
            category = row_group or (get(class_col) if class_col is not None else "") or heading or name
            english = get(drug_col) or name
            g = short_name(row_group)
            sheet = f"{g}_{short_name(english, 30 - len(g))}" if row_group else english
        out.append({
            "類別": category, "英文名稱": english, "ATC code": atc, "健保代碼": get(nhi_col),
            "備註": "；".join(x for x in [f"IFR 表{table_no}", note] if x), "工作表名稱": sheet,
        })
    return out


def extract(path):
    """回傳 (案件編號, 題目, 藥品表清單)。每個藥品表：{no, title, headers, rows:[匯入範例格式的列]}。

    同一份 IFR 內容完全相同的表只取第一張；內文提到的 ATC 另外放在 no="內文" 的表。
    """
    document = docx.Document(str(path))
    accept_revisions(document)  # 匯入的 IFR 一律先「接受全部修訂」再讀（R21）
    tables, recent, table_no, title, seen = [], [], 0, "", set()
    paras = []
    for kind, item in iter_blocks(document):
        if kind == "p":
            if item:
                recent = (recent + [item])[-4:]
                head = re.match(r"[\x00-\x7F]{25,}", item)
                if not title and head and not re.search(r"(?i)case no|note to|to cm|^\s*(ifr\b|\d)", head.group()):
                    title = re.sub(r"(?i)^\s*topic\s*:\s*", "", head.group()).strip()
                for m in PARA_ATC.finditer(item):
                    paras.append((item, m.group(1)))
            continue
        table_no += 1
        if len(item.rows) < 2:
            continue
        heading = _short_title(recent)
        rows = table_rows(item, heading, table_no)
        if not rows:
            continue
        key = tuple((r["英文名稱"], r["ATC code"]) for r in rows)
        if key in seen:
            continue
        seen.add(key)
        recent = []
        tables.append({"no": table_no, "title": heading or rows[0]["類別"], "headers": [], "rows": rows})
    table_codes = {c for t in tables for r in t["rows"] for c in _codes_of(r["ATC code"])}
    para_rows, used = [], set()
    for sentence, snippet in paras:
        parsed = atc_rules.parse_cell(snippet, only_codes=True)
        codes = [c for it in parsed["items"] for c in it["codes"]]
        new = [c for c in codes if c not in table_codes and c not in used]
        if not new:
            continue
        used.update(new)
        before = re.split(r"[(（]?\s*ATC", sentence, flags=re.I)[0]
        label = BULLET.sub("", re.split(r"[，,:：]", before)[-1]).strip()[-20:] or "內文"
        para_rows.append({"類別": label, "英文名稱": label, "ATC code": "、".join(new), "健保代碼": "",
                          "備註": f"IFR 內文，需確認：{sentence[:80]}", "工作表名稱": label[:31]})
    if para_rows:
        tables.append({"no": "內文", "title": "內文中的 ATC", "headers": [], "rows": para_rows})
    used = set()
    for t in tables:
        for r in t["rows"]:
            r["工作表名稱"] = unique_sheet(r["工作表名稱"], used)
    return case_number(path, document), title, tables


def write_input(rows, path):
    """寫成匯入範例格式的案件藥物清單。"""
    from openpyxl import Workbook
    from openpyxl.styles import Font

    wb = Workbook()
    ws = wb.active
    ws.title = "藥品清單"
    ws.append(INPUT_COLUMNS)
    for c in ws[1]:
        c.font = Font(bold=True)
    for r in rows:
        ws.append([r.get(k, "") for k in INPUT_COLUMNS])
    for col, w in zip("ABCDEF", [30, 30, 40, 16, 40, 28]):
        ws.column_dimensions[col].width = w
    wb.save(path)
    return path


if __name__ == "__main__":
    for f in sys.argv[1:]:
        case, title, tables = extract(f)
        print(f"== {Path(f).name}  案號={case}  題目={title[:50]}")
        for t in tables:
            print(f"  表{t['no']}「{t['title']}」 {len(t['rows'])} 列")
            for r in t["rows"][:5]:
                print("     ", r["類別"][:20], "|", r["英文名稱"][:22], "|", r["ATC code"][:40], "|", r["工作表名稱"])
