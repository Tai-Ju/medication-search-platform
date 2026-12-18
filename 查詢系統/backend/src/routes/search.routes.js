const express = require("express");
const { optionalAuth } = require("../middleware/auth");
const { clean } = require("../lib/text");
const { isIcdType, searchIcd } = require("../features/icd/icd");
const { searchLoinc } = require("../features/loinc/loinc");
const { searchMedication } = require("../features/medication/medication");
const { recordHistory } = require("../services/history");

const router = express.Router();

router.post("/", optionalAuth, async (req, res) => {
  try {
    const type = String(req.body?.type || "").toUpperCase();
    const field = String(req.body?.field || "all");
    const keyword = clean(req.body?.keyword);
    let results = [];

    if (isIcdType(type)) results = await searchIcd(type, req.body || {});
    else if (type === "LOINC") results = await searchLoinc(req.body || {});
    else if (type === "MEDICATION" || type === "DRUG") results = await searchMedication(req.body || {});
    else return res.status(400).json({ message: "不認識的查詢類型" });

    if (field !== "same_atc") await recordHistory(req, type, keyword, field, results.length);
    return res.json({ results });
  } catch (error) {
    console.error("search error:", error);
    return res.status(500).json({ message: "查詢失敗" });
  }
});

module.exports = router;
