"""串接 FDA 許可證、FDA ATC、健保用藥 3 個政府開放資料，產生藥物字典表。

另外選用 FDA 仿單或外盒（39）、藥品外觀（42）：有檔案就帶入連結與外觀，沒有就留空。

執行：python build_medication_dictionary.py [--as-of 2026-11-03]

來源可換成 API 網址（FDA 回傳單層 ZIP，健保回傳 CSV），見 README.md。
"""
import argparse
import json
import re
from datetime import date
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
RAW = HERE / "gov_rawdata"
SOURCES = {
    "license": RAW / "36_2.csv",  # 或 https://data.fda.gov.tw/data/opendata/export/36/csv
    "atc": RAW / "41_2.csv",  # 或 https://data.fda.gov.tw/data/opendata/export/41/csv
    "nhi": RAW / "A21030000I-E41001-001.csv",  # 或 https://info.nhi.gov.tw/api/iode0000s01/Dataset?rId=A21030000I-E41001-001
}
# 選用來源：檔案不存在時照樣建表，這幾欄留空。由 update_sources.py 下載。
OPTIONAL_SOURCES = {
    "leaflet": RAW / "39_2.csv",  # FDA 仿單或外盒（39）：https://data.fda.gov.tw/data/opendata/export/39/csv
    "appearance": RAW / "42_2.csv",  # FDA 藥品外觀（42）：https://data.fda.gov.tw/data/opendata/export/42/csv
}
LEAFLET_COLUMNS = ["leaflet_url", "box_image_url"]
APPEARANCE_COLUMNS = ["appearance", "appearance_image_url"]
ATC_FORMAT = r"^[A-Z]\d{2}([A-Z]([A-Z](\d{2})?)?)?$"
OPEN_END = "9991231"
# 健保代碼第 1 碼 → 允許的 licId 前 2 碼。字母依健保署《全民健康保險藥品編碼原則》，
# 前 2 碼依 FDA 字別代碼表；C 不在官方文件，是由資料推論。見 README「健保代碼第 1 碼」。
CODE_LETTER_PREFIXES = {
    "A": {"01", "51"},
    "B": {"02", "52"},
    "C": {"03"},
    "J": {"09", "59"},
    "K": {"10", "60"},
    "N": {"12"},
    "P": {"13"},
    "R": {"15"},
    "S": {"16"},
    "V": {"20", "70"},
    "W": {"21", "71"},
    "Y": {"22", "72"},
    "Z": {"23"},
}
# 這些代碼的 licId 不是許可證號碼，不串接許可證。
NON_LICENSE_LETTERS = {"H": "h_series", "X": "x_series"}


def read_source(path_or_url):
    # FDA 的 API 網址沒有 .zip 副檔名，要明確指定解壓縮
    compression = "zip" if "data.fda.gov.tw" in str(path_or_url) else "infer"
    return pd.read_csv(path_or_url, dtype=str, keep_default_na=False, encoding="utf-8-sig", compression=compression)


def roc_to_iso(value):
    """把民國日期（1151103）轉成 2026-11-03；9991231 視為沒有迄日。"""
    value = value.strip().zfill(7)
    if value == OPEN_END or not value.isdigit():
        return ""
    return f"{int(value[:3]) + 1911:04d}-{value[3:5]}-{value[5:7]}"


def iso_to_roc(value):
    y, m, d = value.split("-")
    return f"{int(y) - 1911:03d}{m}{d}"


def join_unique(series):
    return " | ".join(dict.fromkeys(v.strip() for v in series if v.strip()))


def find_column(df, *keywords, required=True):
    """找第一個欄名含有所有關鍵字的欄位。FDA 偶爾調整欄名，用關鍵字比對較穩。"""
    for name in df.columns:
        if all(k in name for k in keywords):
            return name
    if required:
        raise KeyError(f"找不到含有 {keywords} 的欄位，實際欄位：{list(df.columns)}")
    return None


def build_leaflet_table(path):
    """39 仿單或外盒：每張許可證可能有多張圖，合併成一格，以 | 分隔。"""
    if not path.exists():
        return pd.DataFrame(columns=["license_no", *LEAFLET_COLUMNS])
    raw = read_source(path)
    df = pd.DataFrame({
        "license_no": raw[find_column(raw, "許可證字號")].str.strip(),
        "leaflet_url": raw[find_column(raw, "仿單")],
        "box_image_url": raw[find_column(raw, "外盒")],
    })
    return df.groupby("license_no", sort=False).agg(join_unique).reset_index()


def build_appearance_table(path):
    """42 藥品外觀：形狀、顏色、刻痕、尺寸、標註合成一句，圖檔連結另一欄。"""
    if not path.exists():
        return pd.DataFrame(columns=["license_no", *APPEARANCE_COLUMNS])
    raw = read_source(path)
    parts = [("形狀", "形狀"), ("特殊劑型", "特殊劑型"), ("顏色", "顏色"), ("特殊氣味", "氣味"),
             ("刻痕", "刻痕"), ("尺寸", "尺寸"), ("標註一", "標註一"), ("標註二", "標註二")]
    cols = [(find_column(raw, key, required=False), label) for key, label in parts]
    cols = [(c, label) for c, label in cols if c]

    def describe(row):
        return "、".join(f"{label}：{row[c].strip()}" for c, label in cols if row[c].strip())

    df = pd.DataFrame({
        "license_no": raw[find_column(raw, "許可證字號")].str.strip(),
        "appearance": raw.apply(describe, axis=1),
        "appearance_image_url": raw[find_column(raw, "圖檔")],
    })
    return df.groupby("license_no", sort=False).agg(join_unique).reset_index()


def build_license_table(raw):
    """一張許可證一列。FDA 同一字號有多個製造廠時，原始檔會有多列，這裡合併製造廠。"""
    df = raw.copy()
    df["license_word"] = df["許可證字號"].str.extract(r"^(.+?字)第")[0]
    df["license_num"] = df["許可證字號"].str.extract(r"第(R?\d+)號")[0]

    # 健保連結的 licId = 2 碼字別代碼 + 許可證號碼。字別代碼由 FDA 通關簽審文件編號第 5-6 碼歸納。
    customs = df["通關簽審文件編號"].str.extract(r"^DH[AY]\d(\d{2})(R?\d{5,6})\d{2}$")
    known = df.assign(prefix=customs[0])[customs[1] == df["license_num"]]
    prefix_map = known.groupby("license_word")["prefix"].agg(lambda s: s.mode().iat[0])
    missing = set(df["license_word"]) - set(prefix_map.index)
    if missing:
        raise ValueError(f"字別沒有 licId 代碼：{missing}")
    df["lic_id"] = df["license_word"].map(prefix_map) + df["license_num"]

    license_table = df.groupby("許可證字號", sort=False).agg(
        lic_id=("lic_id", "first"),
        license_type=("許可證種類", lambda s: s.iat[0].replace("　", "")),
        name_zh=("中文品名", "first"),
        name_en=("英文品名", "first"),
        dosage_form=("劑型", "first"),
        package=("包裝", "first"),
        main_ingredient=("主成分略述", "first"),
        indication=("適應症", "first"),
        dosage_usage=("用法用量", "first"),
        drug_class=("藥品類別", "first"),
        controlled_level=("管制藥品分類級別", "first"),
        cancel_status=("註銷狀態", "first"),
        cancel_date=("註銷日期", "first"),
        cancel_reason=("註銷理由", "first"),
        license_valid_until=("有效日期", "first"),
        license_issue_date=("發證日期", "first"),
        applicant=("申請商名稱", "first"),
        manufacturers=("製造商名稱", join_unique),
        fda_updated=("異動日期", "first"),
    ).reset_index().rename(columns={"許可證字號": "license_no"})
    if license_table["lic_id"].duplicated().any():
        raise ValueError("lic_id 對應到多張許可證")
    return license_table, prefix_map


def build_atc_table(raw):
    """一張許可證一個 ATC 角色一列。去除前後空白與完全重複列。"""
    df = pd.DataFrame({
        "license_no": raw["許可證字號"],
        "role": raw["主或次項"],
        "atc_code": raw["代碼"].str.strip(),
        "atc_name_en": raw["英文分類名稱"].str.strip(),
    }).drop_duplicates(["license_no", "role", "atc_code"])
    df["atc_level"] = df["atc_code"].str.len().map({1: 1, 3: 2, 4: 3, 5: 4, 7: 5})
    return df


def join_sorted(series):
    return " | ".join(sorted({v.strip() for v in series if v.strip()}))


def summarize_atc(atc):
    """FDA 次項依代碼排序後串接。

    FDA 41 沒有次項順序欄位，官方也未定義次項先後的意義；同一許可證的次項列順序在不同週的檔案會變動
    （例：衛署藥製字第049516號 11-13 版為 C08CA02、C09AA02，11-27 版為 C09AA02、C08CA02）。
    排序後，內容相同的版本輸出也相同，比對時不會出現只是順序不同的差異。
    """
    primary = atc[atc["role"] == "主"].drop_duplicates("license_no").set_index("license_no")
    secondary = atc[atc["role"] == "次"].groupby("license_no")["atc_code"].agg(join_sorted)
    return pd.DataFrame({
        "fda_atc_primary": primary["atc_code"],
        "fda_atc_primary_name": primary["atc_name_en"],
        "fda_atc_secondary": secondary,
    }).rename_axis("license_no").reset_index().fillna("")


def build_nhi_table(raw, as_of_roc):
    """一個健保代碼一列，取查詢日當下生效的版本。"""
    df = raw.copy()
    df["start"] = df["有效起日"].str.strip().str.zfill(7)
    df["end"] = df["有效迄日"].str.strip().str.zfill(7)
    df["price"] = pd.to_numeric(df["支付價"], errors="coerce").fillna(0)
    df["lic_id"] = df["藥品代碼超連結"].str.extract(r"licId=([^&\s]+)")[0].fillna("")
    # C 開頭的 licId 只有 6 碼號碼，少了字別代碼 03
    short_c = df["藥品代號"].str.startswith("C") & (df["lic_id"].str.len() == 6)
    df.loc[short_c, "lic_id"] = "03" + df.loc[short_c, "lic_id"]
    df = df.sort_values(["藥品代號", "start"])

    # 每個代碼最新一筆的迄日都是 9991231，所以用支付價判斷是否給付，不用迄日判斷
    effective = df[df["start"] <= as_of_roc]
    current = effective.groupby("藥品代號").tail(1).set_index("藥品代號")
    paid = df[df["price"] > 0]
    result = pd.DataFrame({
        "nhi_name_en": current["藥品英文名稱"],
        "nhi_name_zh": current["藥品中文名稱"],
        "nhi_ingredient": current["成分"],
        "nhi_dosage_form": current["劑型"],
        "nhi_category": current["藥品分類"],
        "nhi_atc": current["ATC代碼"].str.strip(),
        "lic_id": current["lic_id"],
        "nhi_price": current["支付價"],
        "nhi_status": current["price"].map(lambda p: "paid" if p > 0 else "not_paid"),
        "nhi_first_start": df.groupby("藥品代號")["start"].first().map(roc_to_iso),
        "nhi_last_paid_start": paid.groupby("藥品代號")["start"].last().map(roc_to_iso),
        "nhi_last_paid_end": paid.groupby("藥品代號")["end"].last().map(roc_to_iso),
    }).fillna("")
    result = result.rename_axis("nhi_code").reset_index()
    letters = result["nhi_code"].str[0]
    result["nhi_code_type"] = letters.map(NON_LICENSE_LETTERS).fillna("license")
    result["nhi_code_prefix_mismatch"] = [
        letter not in NON_LICENSE_LETTERS and lic_id[:2] not in CODE_LETTER_PREFIXES.get(letter, ())
        for letter, lic_id in zip(letters, result["lic_id"])
    ]
    return result


def atc_status(row):
    """回傳 (atc_status, review_reason)。"""
    nhi = row["nhi_atc"]
    primary = row["fda_atc_primary"]
    secondary = [c for c in row["fda_atc_secondary"].split(" | ") if c]
    if row["nhi_code_prefix_mismatch"]:
        return "manual_review", "nhi_code_prefix_mismatch"
    if row["join_status"] == "nhi_only":
        return ("manual_review", "no_license_match") if nhi else ("no_atc", "")
    if not primary and not secondary:
        return ("manual_review", "nhi_atc_only") if nhi else ("no_atc", "")
    if not primary:
        return "manual_review", "fda_secondary_only"
    if not nhi or nhi == primary:
        return "official_matched", ""
    if not re.match(ATC_FORMAT, nhi):
        return "manual_review", "nhi_atc_bad_format"
    if nhi.startswith(primary) or primary.startswith(nhi):
        return "manual_review", "atc_level_differs"
    if nhi in secondary:
        return "manual_review", "nhi_equals_fda_secondary"
    if any(nhi.startswith(c) or c.startswith(nhi) for c in secondary):
        return "manual_review", "nhi_near_fda_secondary"
    return "manual_review", "atc_conflict"


def license_status(row, as_of):
    if row["join_status"] == "nhi_only":
        return "no_license"
    if row["cancel_status"] == "已註銷":
        return "cancelled"
    if row["cancel_status"] == "已廢止":
        return "revoked"
    if row["license_valid_until"].replace("/", "-") < as_of:
        return "expired"
    return "active"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--as-of", default=date.today().isoformat(), help="狀態判斷的基準日 YYYY-MM-DD")
    parser.add_argument("--out", default=str(HERE), help="輸出資料夾")
    args = parser.parse_args()
    out = Path(args.out)

    raw_license = read_source(SOURCES["license"])
    raw_atc = read_source(SOURCES["atc"])
    raw_nhi = read_source(SOURCES["nhi"])

    licenses, prefix_map = build_license_table(raw_license)
    atc = build_atc_table(raw_atc)
    nhi = build_nhi_table(raw_nhi, iso_to_roc(args.as_of))

    leaflet = build_leaflet_table(OPTIONAL_SOURCES["leaflet"])
    appearance = build_appearance_table(OPTIONAL_SOURCES["appearance"])

    merged = licenses.merge(summarize_atc(atc), on="license_no", how="left")
    merged = merged.merge(leaflet, on="license_no", how="left")
    merged = merged.merge(appearance, on="license_no", how="left")
    merged = merged.merge(nhi, on="lic_id", how="outer", indicator=True)
    merged["join_status"] = merged["_merge"].map({"both": "matched", "left_only": "license_only", "right_only": "nhi_only"}).astype(str)
    merged = merged.drop(columns="_merge")
    text_cols = merged.columns.difference(["join_status"])
    merged[text_cols] = merged[text_cols].fillna("")
    merged.loc[merged["join_status"] == "license_only", "nhi_status"] = "not_listed"

    status = merged.apply(atc_status, axis=1, result_type="expand")
    merged["atc_status"], merged["review_reason"] = status[0], status[1]
    merged["license_status"] = merged.apply(license_status, axis=1, as_of=args.as_of)

    columns = [
        "nhi_code", "nhi_code_type", "license_no", "lic_id", "join_status",
        "atc_status", "review_reason", "license_status", "nhi_status",
        "fda_atc_primary", "fda_atc_primary_name", "fda_atc_secondary", "nhi_atc",
        "name_zh", "name_en", "nhi_name_zh", "nhi_name_en",
        "license_type", "dosage_form", "nhi_dosage_form", "package", "main_ingredient", "nhi_ingredient",
        "indication", "dosage_usage", "leaflet_url", "box_image_url", "appearance", "appearance_image_url",
        "drug_class", "controlled_level", "nhi_category",
        "cancel_status", "cancel_date", "cancel_reason", "license_valid_until", "license_issue_date",
        "applicant", "manufacturers", "fda_updated",
        "nhi_price", "nhi_first_start", "nhi_last_paid_start", "nhi_last_paid_end",
    ]
    dictionary = merged[columns].sort_values(["license_no", "nhi_code"], kind="stable")
    dictionary.to_csv(out / "medication_dictionary.csv", index=False, encoding="utf-8-sig")

    known_licenses = set(licenses["license_no"])
    atc["in_license_master"] = atc["license_no"].isin(known_licenses)
    atc.to_csv(out / "medication_license_atc.csv", index=False, encoding="utf-8-sig")

    report = {
        "as_of": args.as_of,
        "source_rows": {"fda_license": len(raw_license), "fda_atc": len(raw_atc), "nhi": len(raw_nhi),
                        "fda_leaflet_licenses": len(leaflet), "fda_appearance_licenses": len(appearance)},
        "filled": {c: int((dictionary[c] != "").sum()) for c in [*LEAFLET_COLUMNS, *APPEARANCE_COLUMNS, "dosage_usage"]},
        "unique": {"license_no": len(licenses), "nhi_code": len(nhi)},
        "dictionary_rows": len(dictionary),
        "join_status": dictionary["join_status"].value_counts().to_dict(),
        "nhi_code_type": dictionary.loc[dictionary["nhi_code_type"] != "", "nhi_code_type"].value_counts().to_dict(),
        "atc_status": dictionary["atc_status"].value_counts().to_dict(),
        "review_reason": dictionary.loc[dictionary["review_reason"] != "", "review_reason"].value_counts().to_dict(),
        "license_status": dictionary["license_status"].value_counts().to_dict(),
        "nhi_status": dictionary["nhi_status"].value_counts().to_dict(),
        "paid_with_inactive_license": dictionary[(dictionary["nhi_status"] == "paid") & dictionary["license_status"].isin(["cancelled", "revoked", "expired"])]["license_status"].value_counts().to_dict(),
        "atc_license_not_in_master": sorted(set(atc["license_no"]) - known_licenses),
        "lic_id_prefix_map": prefix_map.to_dict(),
    }
    (out / "medication_build_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
