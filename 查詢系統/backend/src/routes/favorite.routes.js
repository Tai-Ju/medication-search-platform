const express = require("express");
const { getDb } = require("../config/db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

function toFavorite(doc) {
  return {
    _id: String(doc._id),
    userId: doc.userId,
    codeSystem: doc.codeSystem,
    code: doc.code,
    title: doc.title || doc.zh || doc.en || doc.code,
    zh: doc.zh || "",
    en: doc.en || "",
    cn: doc.cn || "",
    createdAt: doc.createdAt,
  };
}

router.get("/", requireAuth, async (req, res) => {
  try {
    const list = await getDb()
      .collection("USER_DB.favorites")
      .find({ userId: String(req.user.id) })
      .sort({ createdAt: -1 })
      .limit(500)
      .toArray();

    return res.json(list.map(toFavorite));
  } catch (error) {
    console.error("favorites list error:", error);
    return res.status(500).json({ message: "收藏資料載入失敗" });
  }
});

router.post("/toggle", requireAuth, async (req, res) => {
  try {
    const codeSystem = String(req.body?.codeSystem || "").trim();
    const code = String(req.body?.code || "").trim();
    if (!codeSystem || !code) {
      return res.status(400).json({ message: "缺少代碼" });
    }

    const favorites = getDb().collection("USER_DB.favorites");
    const userId = String(req.user.id);
    const existing = await favorites.findOne({ userId, codeSystem, code });

    if (existing) {
      await favorites.deleteOne({ _id: existing._id });
      return res.json({ favorited: false });
    }

    await favorites.insertOne({
      userId,
      codeSystem,
      code,
      title: req.body?.zh || req.body?.title || req.body?.en || code,
      zh: req.body?.zh || "",
      en: req.body?.en || "",
      cn: req.body?.cn || "",
      createdAt: new Date(),
    });

    return res.json({ favorited: true });
  } catch (error) {
    console.error("favorite toggle error:", error);
    return res.status(500).json({ message: "收藏操作失敗" });
  }
});

module.exports = router;
