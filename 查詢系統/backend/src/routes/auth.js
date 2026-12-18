const express = require("express");
const bcrypt = require("bcryptjs");
const { getDb } = require("../config/db");
const { signUser } = require("../middleware/auth");

const router = express.Router();

function publicUser(user) {
  return {
    id: String(user._id),
    username: user.username,
    role: user.role || "user",
  };
}

router.post("/login", async (req, res) => {
  try {
    const username = String(req.body?.username || "").trim();
    const password = String(req.body?.password || "");
    const role = String(req.body?.role || "user");

    if (!username || !password) {
      return res.status(400).json({ message: "請輸入帳號與密碼" });
    }

    const user = await getDb().collection("USER_DB.users").findOne({ username });
    if (!user) {
      return res.status(401).json({ message: "帳號或密碼錯誤" });
    }

    const matched = await bcrypt.compare(password, user.passwordHash || "");
    if (!matched) {
      return res.status(401).json({ message: "帳號或密碼錯誤" });
    }

    if (role && user.role && user.role !== role) {
      return res.status(401).json({
        message: user.role === "admin" ? "這個帳號是管理員，請改選管理員" : "這個帳號是使用者，請改選使用者",
      });
    }

    return res.json({
      token: signUser(user),
      user: publicUser(user),
    });
  } catch (error) {
    console.error("login error:", error);
    return res.status(500).json({ message: "登入失敗" });
  }
});

router.post("/register", async (req, res) => {
  try {
    const username = String(req.body?.username || "").trim();
    const password = String(req.body?.password || "");
    const role = req.body?.role === "admin" ? "admin" : "user";
    const registerCode = String(req.body?.registerCode || "");
    const expectedCode = String(process.env.ADMIN_REGISTER_CODE || "");
    if (!expectedCode || expectedCode === "請換成自己的註冊碼") {
      return res.status(500).json({ message: "這台電腦還沒設定註冊碼" });
    }

    if (!username || !password) {
      return res.status(400).json({ message: "請填寫帳號與密碼" });
    }
    if (password.length < 4) {
      return res.status(400).json({ message: "密碼至少 4 個字" });
    }
    if (registerCode !== expectedCode) {
      return res.status(400).json({ message: "註冊碼不正確" });
    }

    const users = getDb().collection("USER_DB.users");
    const existing = await users.findOne({ username });
    if (existing) {
      return res.status(409).json({ message: "這個帳號已經有人用了" });
    }

    const now = new Date();
    const inserted = await users.insertOne({
      username,
      passwordHash: await bcrypt.hash(password, 10),
      role,
      createdAt: now,
      updatedAt: now,
    });

    const user = {
      _id: inserted.insertedId,
      username,
      role,
    };

    return res.status(201).json({
      token: signUser(user),
      user: publicUser(user),
    });
  } catch (error) {
    console.error("register error:", error);
    return res.status(500).json({ message: "註冊失敗" });
  }
});

module.exports = router;
