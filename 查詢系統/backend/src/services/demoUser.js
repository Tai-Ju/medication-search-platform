const bcrypt = require("bcryptjs");
const { getDb } = require("../config/db");

async function ensureDemoUser() {
  const username = String(process.env.DEMO_USERNAME || "").trim();
  const password = String(process.env.DEMO_PASSWORD || "");
  if (!username || !password) return;

  const users = getDb().collection("USER_DB.users");
  const existing = await users.findOne({ username });
  if (existing) {
    const matched = await bcrypt.compare(password, existing.passwordHash || "");
    if (!matched) {
      await users.updateOne(
        { _id: existing._id },
        { $set: { passwordHash: await bcrypt.hash(password, 10), updatedAt: new Date() } },
      );
      console.log(`[backend] 已依 .env 更新本機登入帳號 ${username} 的密碼`);
    }
    return;
  }

  const now = new Date();
  await users.insertOne({
    username,
    passwordHash: await bcrypt.hash(password, 10),
    role: "user",
    createdAt: now,
    updatedAt: now,
  });
  console.log(`[backend] 已建立本機登入帳號 ${username}`);
}

module.exports = { ensureDemoUser };
