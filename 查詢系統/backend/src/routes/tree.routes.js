const express = require("express");
const { clean } = require("../lib/text");
const { isIcdType, loadIcdTree } = require("../features/icd/icd");
const { loadLoincTree } = require("../features/loinc/loinc");
const { getWhoTree } = require("../features/medication/whoAtc");

const router = express.Router();

router.get("/", async (req, res) => {
  try {
    const type = String(req.query.type || "LOINC").toUpperCase();
    const hierarchy = String(req.query.hierarchy || "component_by_system");
    const parentNodeKey = clean(req.query.parentNodeKey);
    let data = [];

    if (isIcdType(type)) data = await loadIcdTree(type, parentNodeKey);
    else if (type === "LOINC") data = await loadLoincTree(hierarchy, parentNodeKey);
    else if ((type === "MEDICATION" || type === "DRUG") && !parentNodeKey) data = await getWhoTree();

    return res.json({
      success: true,
      type,
      hierarchy,
      parentNodeKey,
      count: data.length,
      data,
    });
  } catch (error) {
    console.error("tree error:", error);
    return res.status(500).json({ message: "分類樹載入失敗" });
  }
});

module.exports = router;
