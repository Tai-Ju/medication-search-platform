const express = require("express");
const { getDb } = require("../config/db");
const { clean } = require("../lib/text");

const router = express.Router();

function side(prefix, row) {
  const code = clean(row[prefix]);
  if (!code) return null;
  return {
    codeSystem: prefix.toUpperCase(),
    code,
    zh: clean(row[`${prefix}_zh`]),
    en: clean(row[`${prefix}_en`]),
    cn: clean(row[`${prefix}_cn`]),
  };
}

function score(row) {
  return ["icd9", "icd10", "icd11"].reduce((total, key) => total + (clean(row[key]) ? 1 : 0), 0);
}

router.post("/", async (req, res) => {
  try {
    const type = String(req.body?.type || "").toLowerCase();
    const code = clean(req.body?.code);
    if (!["icd9", "icd10", "icd11"].includes(type) || !code) {
      return res.json({ icd9: null, icd10: null, icd11: null });
    }

    const rows = await getDb()
      .collection("ICD_DB.ICD_9_10_11")
      .find({ [type]: code, no_map: { $ne: true } })
      .limit(30)
      .toArray();

    rows.sort((a, b) => score(b) - score(a));
    const row = rows[0];
    if (!row) {
      return res.json({ icd9: null, icd10: null, icd11: null });
    }

    return res.json({
      icd9: side("icd9", row),
      icd10: side("icd10", row),
      icd11: side("icd11", row),
    });
  } catch (error) {
    console.error("mapping error:", error);
    return res.status(500).json({ message: "對照查詢失敗" });
  }
});

module.exports = router;
