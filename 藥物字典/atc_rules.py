"""ATC 寫法解析規則（Word IFR、Excel 清單、貼上文字共用同一套）。

原則：每一段原文都要有結果，不靜默丟掉。
  採用   ：看得懂，用來撈藥
  需確認 ：系統有解讀，但請 CM 確認（xx、小寫、寫在內文…）
  未採用 ：看不懂，保留原文並說明原因

支援寫法
  分隔     逗號、頓號、分號、斜線、空白、換行（全形半形都可以）
  上層碼   C09A 或 C09A*：含 C09A 底下全部
  中間 *   C09*A01：* 代表 1 個任意字元，依字典展開成實際存在的代碼
  範圍     L01FG01~L01FG10、L01FG01–L01FG10、L01FG01 到 L01FG10：依字典展開
  排除     J01（排除 J01X）、except J01X、!J01X：J01X 開頭的藥從結果扣除
  舊版碼   舊版N03AX12：當成歷史碼一起撈
  括號註記 N05BA(抗焦慮)：註記略過
  小寫 x   和 * 一樣代表 1 個任意字元：C09xA01＝C09*A01；J05AExx＝J05AE 底下全部
  小寫     n03ax09：轉大寫，x 視為任意字元後依字典展開（需確認）
  打錯     NO3AX09：提供建議碼 N03AX09，不自動替換（需確認）
"""
import re
import unicodedata

RULES_VERSION = "2026-12-15b"

FULL = re.compile(r"^[A-Z]\d{2}(?:[A-Z](?:[A-Z](?:\d{2})?)?)?$")       # 1/3/4/5/7 碼
ATC_LIKE = re.compile(r"(?<![A-Za-z0-9])([A-Za-z]\d{2}[A-Za-z0-9*]*)(?![A-Za-z0-9])")
SPLIT = re.compile(r"[,，、;；/／\s]+")
EXCL = re.compile(r"(?:排除|除外|不含|不包括|except|excluding|excl\.?)\s*[:：]?\s*([^;；。)]*)", re.I)
RANGE = re.compile(r"([A-Za-z]\d{2}[A-Za-z0-9]*)\s*(?:~|到|至|-)\s*([A-Za-z]\d{2}[A-Za-z0-9]*)")
NOTE = re.compile(r"([A-Za-z0-9*~]+)\s*\(([^)]*)\)")
CONFUSE = str.maketrans({"O": "0", "I": "1", "S": "5"})
EMPTY = {"—", "–", "-", "－", "~", "NA", "N/A", "無", ""}


def normalize(text):
    """全形轉半形、各種連接號統一成 ~、去掉不換行空白。"""
    text = unicodedata.normalize("NFKC", str(text or "")).replace("\xa0", " ")
    text = re.sub(r"[–—―〜]", "~", text)
    return text.strip()


def _item(raw, kind, status, msg="", codes=None, role="納入", code=""):
    codes = list(codes or [])
    return {"raw": raw, "code": code or (codes[0] if len(codes) == 1 else ""), "codes": codes,
            "kind": kind, "status": status, "msg": msg, "role": role}


def expand_pattern(pattern, known):
    """中間 * → 1 個任意字元，回傳字典裡實際存在、長度相同的代碼。"""
    rx = re.compile("^" + re.escape(pattern).replace(r"\*", "[A-Z0-9]") + "$")
    return sorted(c for c in known if len(c) == len(pattern) and rx.match(c))


def expand_range(a, b, known):
    return sorted(c for c in known if len(c) == len(a) and a <= c <= b)


def classify(token, known=None, note=""):
    """一段原文 → 一個結果（dict）。known：字典裡所有存在的 ATC 代碼。"""
    raw = token if not note else f"{token}({note})"
    known = known or set()
    t = token.strip("()")
    notes = [f"括號註記「{note}」已略過"] if note else []
    hist = False
    if t.startswith("舊版"):
        t, hist = t[2:].strip(), True

    m = re.fullmatch(r"([A-Za-z]\d{2}[A-Za-z0-9]*)~([A-Za-z]\d{2}[A-Za-z0-9]*)", t)
    if m:
        a, b = m.group(1).upper(), m.group(2).upper()
        if FULL.match(a) and FULL.match(b) and len(a) == len(b) and a <= b:
            codes = expand_range(a, b, known)
            if not codes:
                return _item(raw, "範圍", "需確認", f"{a}~{b} 在字典裡找不到代碼", code=f"{a}~{b}")
            return _item(raw, "範圍", "採用", "；".join(notes + [f"展開為 {len(codes)} 個代碼：{'、'.join(codes)}"]),
                         codes, code=f"{a}~{b}")
        return _item(raw, "範圍", "未採用", "範圍兩端不是同長度的 ATC 代碼")

    if "x" in t and re.fullmatch(r"[A-Za-z]\d{2}[A-Za-z0-9*]*", t):  # 小寫 x＝任意字元（同 *）
        lower = t[1:].replace("x", "") == t[1:].replace("x", "").lower() and t != t.upper().replace("X", "x")
        pat = t[0].upper() + "".join("*" if ch == "x" else ch.upper() for ch in t[1:])
        why = "原文為小寫，已轉大寫；" if lower else ""
        core = pat.rstrip("*")
        if "*" not in core and FULL.match(core):
            msg = f"{why}x 代表任一字，解讀為 {core} 底下全部" if len(core) < 7 else f"{why}x 代表任一字"
            return _item(raw, "x 萬用字元", "需確認" if lower else "採用", msg, [core], code=core)
        if re.fullmatch(r"[A-Z]\d{2}[A-Z0-9*]*", core) and len(pat) in (4, 5, 7):
            codes = expand_pattern(pat if len(pat) in (4, 5, 7) else core, known)
            if codes:
                return _item(raw, "x 萬用字元", "需確認" if lower else "採用",
                             f"{why}x 代表任一字，展開為 {len(codes)} 個代碼：{'、'.join(codes)}", codes, code=pat)
            return _item(raw, "x 萬用字元", "需確認", f"{why}x 代表任一字，但字典裡找不到符合 {pat} 的代碼", code=pat)

    if t != t.upper():
        up = t.upper()
        if FULL.match(up.rstrip("*")) and t == t.lower():
            return _item(raw, "小寫", "需確認", f"原文為小寫，已轉成 {up.rstrip('*')}", [up.rstrip("*")])
        return _item(raw, "小寫", "需確認", "部分字母小寫，可能代表任意字元，請確認寫法")

    core = t.rstrip("*")
    if "*" in core:                                                # 中間 *
        if re.fullmatch(r"[A-Z]\d{2}[A-Z0-9*]*", core) and len(core) in (4, 5, 7):
            codes = expand_pattern(core, known)
            if codes:
                return _item(raw, "中間萬用字元", "採用",
                             "；".join(notes + [f"* 代表 1 個任意字元，展開為 {len(codes)} 個代碼：{'、'.join(codes)}"]),
                             codes, code=core)
            return _item(raw, "中間萬用字元", "需確認", "字典裡找不到符合的代碼", code=core)
        return _item(raw, "無法辨識", "未採用", "* 的位置看不懂")

    if FULL.match(core):
        if hist:
            notes.append("標示為舊版（歷史）代碼，一併撈取")
        if t.endswith("*"):
            notes.append(f"{core} 底下全部")
        elif len(core) < 7:
            notes.append(f"上層碼，含 {core} 底下全部")
        return _item(raw, "歷史" if hist else "代碼", "採用", "；".join(notes), [core])

    fixed = core[:1] + core[1:].translate(CONFUSE)
    if FULL.match(fixed) and (not known or fixed in known):
        return _item(raw, "疑似打錯", "需確認", f"可能是 {fixed}，未自動替換", code=fixed)
    return _item(raw, "無法辨識", "未採用", "不是 ATC 格式")


def _tokens(text):
    notes = {m.group(1): m.group(2) for m in NOTE.finditer(text)}
    text = NOTE.sub(lambda m: m.group(1), text)
    text = RANGE.sub(lambda m: f"{m.group(1)}~{m.group(2)}", text)
    out = []
    for tok in SPLIT.split(text):
        tok = tok.strip().strip("()")
        if tok.upper() in EMPTY:
            continue
        out.append((tok, notes.get(tok, "")))
    return out


def parse_cell(text, known=None, only_codes=False):
    """一格（或一段文字）→ {"items": [...], "exclude": [...]}。

    only_codes=True：只挑出長得像 ATC 的片段（用於 IFR 內文、PDF、TXT 這類夾雜文字的來源）。
    """
    text = normalize(text)
    excluded = []
    for m in EXCL.finditer(text):
        for tok, note in _tokens(m.group(1)):
            it = classify(tok, known, note)
            it["role"] = "排除"
            excluded.append(it)
    text = EXCL.sub(" ", text)
    text = re.sub(r"\(\s*\)", " ", text)
    text = re.sub(r"!\s*([A-Za-z]\d{2}[A-Za-z0-9*]*)", lambda m: (excluded.append(
        dict(classify(m.group(1), known), role="排除")) or " "), text)
    if only_codes:
        tokens = []
        for m in re.finditer(r"([A-Za-z]\d{2}[A-Za-z0-9*]*(?:~[A-Za-z]\d{2}[A-Za-z0-9]*)?)",
                             RANGE.sub(lambda m: f"{m.group(1)}~{m.group(2)}", text)):
            tokens.append((m.group(1), ""))
        items = [classify(t, known) for t, _ in tokens]
        items = [i for i in items if i["status"] != "未採用"]
    else:
        items = [classify(t, known, n) for t, n in _tokens(text)]
    return {"items": items, "exclude": excluded}


def looks_like_atc_text(text):
    """這段文字有沒有 ATC 代碼（給內文、TXT、PDF 判斷用）。"""
    return bool(re.search(r"(?<![A-Za-z0-9])[A-Z]\d{2}(?:[A-Z]{1,2}\d{0,2})?\*?(?![A-Za-z0-9])", normalize(text)))
