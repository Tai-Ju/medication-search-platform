const express = require("express");
const { getDb } = require("../config/db");

const router = express.Router();

router.get("/data-version", async (_req, res) => {
  try {
    const doc = await getDb().collection("System_DB.data_version").findOne({ _id: "medication" });
    if (!doc || !doc.asOf) {
      return res.json({ asOf: "", whoAsOf: "", label: "" });
    }
    return res.json({
      asOf: doc.asOf,
      whoAsOf: doc.whoAsOf || "",
      syncedAt: doc.syncedAt || null,
      label: `資料更新至 ${doc.asOf}`,
    });
  } catch (error) {
    console.error("data-version error:", error);
    return res.status(500).json({ message: "讀不到資料基準日" });
  }
});

module.exports = router;
