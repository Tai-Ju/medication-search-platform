const { getDb } = require("../config/db");

async function recordHistory(req, type, keyword, field, resultCount) {
  if (!keyword) return;
  try {
    await getDb().collection("Query_History_DB.query_histories").insertOne({
      userId: req.user?.id || "",
      username: req.user?.username || "",
      type,
      keyword,
      field,
      resultCount,
      createdAt: new Date(),
    });
  } catch (error) {
    console.warn("query history skipped:", error.message);
  }
}

module.exports = { recordHistory };
