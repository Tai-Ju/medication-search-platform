"""統計 FDA 43（詳細處方成分）每張許可證有幾個成分，並和健保「成分」欄比較。

執行：
  python count_fda43_ingredients.py

輸入：gov_rawdata/43_2.csv、gov_rawdata/A21030000I-E41001-001.csv、medication_dictionary.csv
輸出：fda43_許可證成分數統計.xlsx（分布、每張許可證）
"""
from pathlib import Path

import pandas as pd

from search_medication import DICTIONARY, NHI_RAW, split_ingredients

HERE = Path(__file__).resolve().parent
FDA43 = HERE / "gov_rawdata" / "43_2.csv"
OUT = HERE / "fda43_許可證成分數統計.xlsx"
NHI_MAX = 6  # 健保「成分」欄最多列 6 個成分
BINS = [0, 1, 2, 3, 4, 5, 6, 10, 20, 30, 40, 60]
LABELS = ["1", "2", "3", "4", "5", "6", "7–10", "11–20", "21–30", "31–40", "41–60"]


def main():
    read = dict(dtype=str, keep_default_na=False, encoding="utf-8-sig")
    fda = pd.read_csv(FDA43, **read)

    per_license = fda.groupby("許可證字號").agg(
        成分列數=("成分代碼", "size"),
        不重複成分數=("成分代碼", "nunique"),
        處方標示數=("處方標示", "nunique"),
        無含量列數=("含量", lambda s: (s == "").sum()),
    )
    per_license["有重複成分"] = (per_license["成分列數"] > per_license["不重複成分數"]).map({True: "Y", False: ""})

    # 健保：許可證 → 健保代碼數、健保成分數（最多）
    dictionary = pd.read_csv(DICTIONARY, **read)
    lic_of = dictionary[dictionary["nhi_code"] != ""].drop_duplicates("nhi_code").set_index("nhi_code")["license_no"]
    nhi = pd.read_csv(NHI_RAW, **read).drop_duplicates("藥品代號")
    nhi["許可證字號"] = nhi["藥品代號"].map(lic_of).fillna("")
    nhi["健保成分數"] = nhi["成分"].map(lambda t: len(split_ingredients(t)))
    nhi = nhi[nhi["許可證字號"] != ""]
    nhi_per_license = nhi.groupby("許可證字號").agg(
        健保代碼數=("藥品代號", "size"),
        健保成分數最多=("健保成分數", "max"),
        健保代碼=("藥品代號", lambda s: "、".join(sorted(s))),
    )
    table = per_license.join(nhi_per_license, how="left")
    table["健保代碼數"] = table["健保代碼數"].fillna(0).astype(int)

    def compare(row):
        if row["健保代碼數"] == 0:
            return "沒有健保代碼"
        n = row["健保成分數最多"]
        if row["不重複成分數"] > n:
            return "健保可能被截斷" if n == NHI_MAX else "43 較多"
        return "相同" if row["不重複成分數"] == n else "43 較少"

    table["與健保比較"] = table.apply(compare, axis=1)
    table["健保成分數最多"] = table["健保成分數最多"].astype("Int64")
    table = table.reset_index().sort_values(["不重複成分數", "許可證字號"], ascending=[False, True])

    groups = pd.cut(table["不重複成分數"], BINS, labels=LABELS)
    dist = pd.DataFrame({
        "不重複成分數": LABELS,
        "許可證數": groups.value_counts().reindex(LABELS).values,
        "其中有健保代碼": groups[table["健保代碼數"] > 0].value_counts().reindex(LABELS).values,
    })
    compare_counts = table["與健保比較"].value_counts().rename_axis("與健保比較").reset_index(name="許可證數")

    with pd.ExcelWriter(OUT, engine="openpyxl") as writer:
        dist.to_excel(writer, sheet_name="分布", index=False)
        compare_counts.to_excel(writer, sheet_name="分布", index=False, startrow=len(dist) + 3)
        ws = writer.sheets["分布"]
        notes = [
            f"資料：{FDA43.name}，{len(fda)} 列，{len(table)} 張許可證。",
            "不重複成分數：以成分代碼去除重複。成分代碼與成分名稱一對一。",
            "成分列數 > 不重複成分數：同一許可證有多個版本（含量、香味），同一成分重複列出。",
            f"健保可能被截斷：健保成分數 = {NHI_MAX}，且 43 的不重複成分數比較多。",
            "健保成分數最多：同一許可證的健保代碼中，成分數最多的那個。",
        ]
        start = len(dist) + len(compare_counts) + 7
        for i, note in enumerate(notes):
            ws.cell(start + i, 1, note)
        ws.column_dimensions["A"].width = 16
        ws.column_dimensions["B"].width = 12
        ws.column_dimensions["C"].width = 16

        table.to_excel(writer, sheet_name="每張許可證", index=False)
        ws = writer.sheets["每張許可證"]
        ws.freeze_panes = "B2"
        ws.auto_filter.ref = ws.dimensions
        for col, width in zip("ABCDEFGHIJK", [24, 10, 12, 10, 10, 10, 10, 12, 40, 16]):
            ws.column_dimensions[col].width = width

    print(f"{len(table)} 張許可證。已匯出：{OUT}")
    print(dist.to_string(index=False))
    print(compare_counts.to_string(index=False))


if __name__ == "__main__":
    main()
