const express = require("express");
const { getDb } = require("../../../config/db");

const router = express.Router();
const ICD_COLLECTIONS = {
  ICD9: "ICD_DB.ICD9",
  ICD10: "ICD_DB.ICD10",
  ICD11: "ICD_DB.ICD11",
};

router.get("/icd/:system/:code", async (req, res) => {
  try {
    const system = String(req.params.system || "").toUpperCase();
    const collectionName = ICD_COLLECTIONS[system];
    if (!collectionName) {
      return res.status(404).json({ message: "只提供 ICD9、ICD10、ICD11 查詢" });
    }

    const doc = await getDb().collection(collectionName).findOne({
      code: String(req.params.code || "").trim(),
    });
    if (!doc) {
      return res.status(404).json({ message: "找不到這個代碼" });
    }

    return res.json({
      resourceType: "CodeSystem",
      id: `${system}-${doc.code}`,
      url: `local://${system}/${doc.code}`,
      name: doc.zh || doc.en || doc.code,
      concept: [
        {
          code: doc.code,
          display: doc.en || doc.zh || doc.code,
          designation: [
            { language: "zh-TW", value: doc.zh || "" },
            { language: "zh-CN", value: doc.cn || "" },
          ],
        },
      ],
    });
  } catch (error) {
    console.error("fhir lookup error:", error);
    return res.status(500).json({ message: "代碼查詢失敗" });
  }
});

module.exports = router;
