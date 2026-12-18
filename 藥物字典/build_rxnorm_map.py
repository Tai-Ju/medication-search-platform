"""把藥物字典對到 RxNorm（原型）。

讀取：
  medication_dictionary.csv
  gov_rawdata/rxnorm/RxNorm_full_prescribe_*.zip（取最新一包，不用解壓縮）
  也接受已解壓縮的 gov_rawdata/rxnorm/rrf/RXNCONSO.RRF、RXNREL.RRF

輸出：
  medication_rxnorm_map.csv      一列 = 字典表的一列（健保代碼或許可證）
  medication_rxnorm_report.json  筆數統計

對應方式：
  1. 成分（IN）：成分名稱清理後，比對 RxNorm 的 IN 與 PIN 名稱。PIN 透過 RXNREL 找回 IN。
  2. 臨床藥品（SCD）：用「成分 含量 劑型」組出 RxNorm 風格的名稱，比對 SCD 名稱。
只用名稱完全相同（不分大小寫）的比對，不做模糊比對。比不到的列標記原因，留給人工檢查。

用法：
  python build_rxnorm_map.py
  python build_rxnorm_map.py --only-paid   只處理健保有給付的品項
"""

import argparse
import csv
import io
import itertools
import json
import re
import zipfile
from collections import Counter
from datetime import date
from pathlib import Path

BASE = Path(__file__).resolve().parent
DICT_CSV = BASE / "medication_dictionary.csv"
RXNORM_DIR = BASE / "gov_rawdata" / "rxnorm"
OUT_CSV = BASE / "medication_rxnorm_map.csv"
OUT_REPORT = BASE / "medication_rxnorm_report.json"

# 健保／FDA 劑型 → RxNorm 劑型（可能有多個，依序嘗試）
FORM_MAP = {
    "錠劑": ["Oral Tablet"],
    "膜衣錠": ["Oral Tablet"],
    "糖衣錠": ["Oral Tablet"],
    "膠囊劑": ["Oral Capsule"],
    "軟膠囊劑": ["Oral Capsule"],
    "硬膠囊劑": ["Oral Capsule"],
    "持續性藥效錠": ["Extended Release Oral Tablet"],
    "持續性藥效膜衣錠": ["Extended Release Oral Tablet"],
    "持續性膜衣錠": ["Extended Release Oral Tablet"],
    "持續性釋放錠": ["Extended Release Oral Tablet"],
    "持續性藥效膠囊劑": ["Extended Release Oral Capsule"],
    "腸溶錠": ["Delayed Release Oral Tablet"],
    "腸溶膜衣錠": ["Delayed Release Oral Tablet"],
    "腸溶膠囊劑": ["Delayed Release Oral Capsule"],
    "腸溶微粒膠囊劑": ["Delayed Release Oral Capsule"],
    "口溶錠": ["Disintegrating Oral Tablet"],
    "咀嚼錠": ["Chewable Tablet"],
    "注射劑": ["Injection", "Injectable Solution", "Injectable Suspension"],
    "注射液劑": ["Injection", "Injectable Solution"],
    "注射液": ["Injection", "Injectable Solution"],
    "乾粉注射劑": ["Injection", "Injectable Solution"],
    "凍晶注射劑": ["Injection", "Injectable Solution"],
    "凍晶乾燥注射劑": ["Injection", "Injectable Solution"],
    "內服液劑": ["Oral Solution"],
    "糖漿劑": ["Oral Solution"],
    "懸液劑": ["Oral Suspension"],
    "內服顆粒劑": ["Oral Granules"],
    "乳膏劑": ["Topical Cream"],
    "軟膏劑": ["Topical Ointment"],
    "外用凝膠劑": ["Topical Gel"],
    "外用液劑": ["Topical Solution"],
    "點眼液劑": ["Ophthalmic Solution"],
    "點眼膏劑": ["Ophthalmic Ointment"],
    "栓劑": ["Rectal Suppository"],
    "陰道錠": ["Vaginal Tablet"],
    "鼻用噴液劑": ["Nasal Spray"],
    "穿皮貼片劑": ["Transdermal System"],
}

def forms_for(form):
    """先查 FORM_MAP；查不到時，依關鍵字推一個（例：持續釋放膜衣錠 → Extended Release Oral Tablet）。"""
    if form in FORM_MAP:
        return FORM_MAP[form]
    kind = "Tablet" if "錠" in form else "Capsule" if "膠囊" in form else None
    if not kind or "口溶" in form or "陰道" in form or "咀嚼" in form:
        return None
    if "持續" in form:
        return [f"Extended Release Oral {kind}"]
    if "腸溶" in form:
        return [f"Delayed Release Oral {kind}"]
    return [f"Oral {kind}"]


ABBREV = {"HCL": "HYDROCHLORIDE", "HBR": "HYDROBROMIDE", "NA": "SODIUM", "K": "POTASSIUM"}

# 去掉這些字，得到不含鹽類的主成分名
SALT_WORDS = {
    "HYDROCHLORIDE", "HYDROBROMIDE", "SODIUM", "POTASSIUM", "CALCIUM", "MAGNESIUM",
    "PHOSPHATE", "SULFATE", "SULPHATE", "ACETATE", "CITRATE", "TARTRATE", "BITARTRATE",
    "MALEATE", "FUMARATE", "SUCCINATE", "MESYLATE", "MESILATE", "BESYLATE", "BESILATE",
    "TOSYLATE", "NITRATE", "BROMIDE", "CHLORIDE", "LACTATE", "GLUCONATE", "DISODIUM",
    "DIHYDRATE", "MONOHYDRATE", "HEMIHYDRATE", "TRIHYDRATE", "ANHYDROUS", "2H2O", "H2O",
}

UNIT_ALIASES = {"GM": "G", "MCG": "MCG", "UG": "MCG", "MG": "MG", "G": "G", "ML": "ML",
                "IU": "UNT", "U": "UNT", "UNIT": "UNT", "UNITS": "UNT"}

STRENGTH_RE = re.compile(r"^(.*?)\s+([\d.,]+)\s*([A-Za-z]+)(?:\s*/\s*([\d.]*)\s*([A-Za-z]+))?\s*$")


# ---------- 讀 RxNorm ----------

def open_rrf(name):
    """回傳 RRF 檔的文字串流。優先用最新的 zip，其次是解壓縮後的資料夾。"""
    zips = sorted(RXNORM_DIR.glob("RxNorm_full_prescribe_*.zip"), key=lambda p: zip_date(p))
    if zips:
        z = zipfile.ZipFile(zips[-1])
        member = next(m for m in z.namelist() if m.endswith("/" + name) or m == name)
        return io.TextIOWrapper(z.open(member), encoding="utf-8"), zips[-1].name
    for p in [RXNORM_DIR / "rrf" / name, RXNORM_DIR / name]:
        if p.exists():
            return open(p, encoding="utf-8"), str(p.parent.name)
    raise SystemExit(f"找不到 {name}。請把 RxNorm_full_prescribe_*.zip 放到 {RXNORM_DIR}")


def zip_date(p):
    m = re.search(r"_(\d{2})(\d{2})(\d{4})\.zip$", p.name)
    return (m.group(3), m.group(1), m.group(2)) if m else ("0", "0", "0")


def load_rxnorm():
    """RXNCONSO：RXCUI|LAT|TS|LUI|STT|SUI|ISPREF|RXAUI|SAUI|SCUI|SDUI|SAB|TTY|CODE|STR|SRL|SUPPRESS|CVF|"""
    names = {"IN": {}, "PIN": {}, "SCD": {}}
    tty_of = {}
    f, source = open_rrf("RXNCONSO.RRF")
    with f:
        for line in f:
            c = line.rstrip("\n").split("|")
            if len(c) < 17 or c[11] != "RXNORM" or c[16] not in ("N", ""):
                continue
            rxcui, tty, s = c[0], c[12], c[14]
            if tty in names:
                names[tty].setdefault(s.lower(), (rxcui, s))
                tty_of[rxcui] = tty

    # RXNREL：RXCUI1|RXAUI1|STYPE1|REL|RXCUI2|RXAUI2|STYPE2|RELA|...|SAB|...
    # 只用來找 PIN → IN。不依賴方向，用兩端的 TTY 判斷。
    pin_to_in = {}
    f, _ = open_rrf("RXNREL.RRF")
    with f:
        for line in f:
            c = line.split("|")
            if len(c) < 11 or c[10] != "RXNORM" or c[7] not in ("has_form", "form_of"):
                continue
            a, b = c[0], c[4]
            if tty_of.get(a) == "PIN" and tty_of.get(b) == "IN":
                pin_to_in[a] = b
            elif tty_of.get(b) == "PIN" and tty_of.get(a) == "IN":
                pin_to_in[b] = a
    in_name = {v[0]: v[1] for v in names["IN"].values()}
    return names, pin_to_in, in_name, source


# ---------- 解析字典表的成分 ----------

def clean_name(raw):
    s = raw.upper().strip()
    s = re.sub(r"\(\s*(=|EQ TO)[^)]*\)", " ", s)      # (=PARACETAMOL)、(EQ TO ...)
    s = s.replace("(", " ").replace(")", " ")
    s = re.sub(r"[^A-Z0-9\- ]", " ", s)
    return " ".join(ABBREV.get(w, w) for w in s.split())


def name_candidates(raw):
    """同一個成分的幾種寫法，由完整到精簡。"""
    full = clean_name(raw)
    words = full.split()
    base = " ".join(w for w in words if w not in SALT_WORDS)
    out = []
    for s in (full, base, base.rstrip("E")):   # ISONIAZIDE → ISONIAZID
        s = s.strip()
        if s and s not in out:
            out.append(s)
    return out


def parse_ingredients(row):
    """回傳 [(名稱, 含量字串或 None)]。優先用健保成分欄（有含量）。"""
    raw = row.get("nhi_ingredient", "").strip()
    if raw:
        parts = [p.strip() for p in raw.split("+") if p.strip()]
        out = []
        for p in parts:
            m = STRENGTH_RE.match(p)
            if m:
                out.append((m.group(1), (m.group(2), m.group(3), m.group(4), m.group(5))))
            else:
                out.append((p, None))
        return out
    raw = row.get("main_ingredient", "").strip()
    seen, out = set(), []
    for p in raw.split(";;"):
        p = p.strip()
        if p and p.upper() not in seen:
            seen.add(p.upper())
            out.append((p, None))
    return out


def fmt_num(x):
    s = f"{x:.6f}".rstrip("0").rstrip(".")
    return s if s else "0"


def strength_options(st):
    """健保含量 → RxNorm 寫法（可能多種）。例：400 MCG → 0.4 MG；10 MG/GM → 0.01 MG/MG、10 MG/ML。"""
    if st is None:
        return []
    num, unit, den_num, den_unit = st
    try:
        n = float(num.replace(",", ""))
    except ValueError:
        return []
    unit = UNIT_ALIASES.get(unit.upper(), unit.upper())
    if unit == "MCG":
        n, unit = n / 1000, "MG"
    if unit == "G":
        n, unit = n * 1000, "MG"
    if not den_unit:
        return [f"{fmt_num(n)} {unit}"]
    d = float(den_num) if den_num else 1.0
    du = UNIT_ALIASES.get(den_unit.upper(), den_unit.upper())
    n = n / d
    opts = []
    if du == "ML":
        opts.append(f"{fmt_num(n)} {unit}/ML")
    elif du == "G":
        opts.append(f"{fmt_num(n / 1000)} {unit}/MG")
        opts.append(f"{fmt_num(n)} {unit}/ML")
    else:
        opts.append(f"{fmt_num(n)} {unit}/{du}")
    return opts


# ---------- 對應 ----------

def match_ingredient(raw, names, pin_to_in, in_name):
    """回傳 (IN rxcui, IN 名稱, SCD 可能用的名稱清單)。"""
    for cand in name_candidates(raw):
        key = cand.lower()
        if key in names["IN"]:
            rxcui, s = names["IN"][key]
            return rxcui, s, [s]
        if key in names["PIN"]:
            pin_rxcui, pin_s = names["PIN"][key]
            in_rxcui = pin_to_in.get(pin_rxcui)
            if in_rxcui:
                return in_rxcui, in_name.get(in_rxcui, ""), [pin_s, in_name.get(in_rxcui, "")]
    return None, None, []


def map_row(row, names, pin_to_in, in_name):
    ings = parse_ingredients(row)
    if not ings:
        return dict(rxnorm_status="no_ingredient", review_reason="no_ingredient_field")

    matched = [match_ingredient(n, names, pin_to_in, in_name) + (st,) for n, st in ings]
    in_ids = [m[0] for m in matched]
    result = dict(
        ingredients_parsed=";;".join(clean_name(n) for n, _ in ings),
        rxnorm_in_rxcui=";;".join(i or "" for i in in_ids),
        rxnorm_in_name=";;".join(m[1] or "" for m in matched),
    )
    if not any(in_ids):
        return dict(result, rxnorm_status="no_match", review_reason="ingredient_not_found")
    if not all(in_ids):
        return dict(result, rxnorm_status="partial_ingredient", review_reason="some_ingredients_not_found")

    form = (row.get("nhi_dosage_form") or row.get("dosage_form") or "").strip()
    forms = forms_for(form)
    if not forms:
        return dict(result, rxnorm_status="ingredient_only", review_reason="dosage_form_not_mapped")
    if any(m[3] is None for m in matched):
        return dict(result, rxnorm_status="ingredient_only", review_reason="no_strength")

    # 每個成分：可用名稱 × 含量寫法；成分依名稱字母排序，以 " / " 串接
    per_ing = []
    for _, _, scd_names, st in matched:
        opts = [f"{nm} {s}" for nm in scd_names if nm for s in strength_options(st)]
        if not opts:
            return dict(result, rxnorm_status="ingredient_only", review_reason="strength_not_parsed")
        per_ing.append(opts)

    tried = []
    for combo in itertools.islice(itertools.product(*per_ing), 64):
        comps = " / ".join(sorted(combo, key=str.lower))
        for f in forms:
            cand = f"{comps} {f}"
            tried.append(cand)
            hit = names["SCD"].get(cand.lower())
            if hit:
                return dict(result, rxnorm_scd_rxcui=hit[0], rxnorm_scd_name=hit[1],
                            rxnorm_status="scd_matched", review_reason="")
    return dict(result, scd_candidate=tried[0] if tried else "",
                rxnorm_status="ingredient_only", review_reason="scd_not_found")


FIELDS = ["nhi_code", "license_no", "name_en", "nhi_dosage_form", "nhi_ingredient",
          "ingredients_parsed", "rxnorm_in_rxcui", "rxnorm_in_name",
          "rxnorm_scd_rxcui", "rxnorm_scd_name", "scd_candidate",
          "rxnorm_status", "review_reason"]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only-paid", action="store_true", help="只處理健保有給付的品項")
    args = ap.parse_args()

    names, pin_to_in, in_name, source = load_rxnorm()
    print(f"RxNorm 來源：{source}；IN {len(names['IN'])}、PIN {len(names['PIN'])}、SCD {len(names['SCD'])}")

    status, reason = Counter(), Counter()
    total = 0
    with open(DICT_CSV, encoding="utf-8-sig", newline="") as fin, \
         open(OUT_CSV, "w", encoding="utf-8-sig", newline="") as fout:
        w = csv.DictWriter(fout, fieldnames=FIELDS, extrasaction="ignore")
        w.writeheader()
        for row in csv.DictReader(fin):
            if args.only_paid and row.get("nhi_status") != "paid":
                continue
            out = {k: row.get(k, "") for k in FIELDS[:5]}
            out.update(map_row(row, names, pin_to_in, in_name))
            w.writerow(out)
            total += 1
            status[out["rxnorm_status"]] += 1
            if out.get("review_reason"):
                reason[out["review_reason"]] += 1

    report = {
        "as_of": date.today().isoformat(),
        "rxnorm_source": source,
        "only_paid": args.only_paid,
        "rows": total,
        "rxnorm_status": dict(status.most_common()),
        "review_reason": dict(reason.most_common()),
    }
    OUT_REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
