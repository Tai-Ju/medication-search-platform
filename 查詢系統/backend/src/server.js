require("dotenv").config();

const app = require("./app");
const { connectDb } = require("./config/db");
const { ensureDemoUser } = require("./services/demoUser");

const port = Number(process.env.PORT || 8603);
const jwtSecret = String(process.env.JWT_SECRET || "");
if (!jwtSecret || jwtSecret === "change-this-secret" || jwtSecret === "local-search-system-secret") {
  console.error("[backend] 請在 .env 設定一組自己的 JWT_SECRET，不要用範例字");
  process.exit(1);
}

connectDb()
  .then(() => ensureDemoUser())
  .then(() => {
    app.listen(port, "0.0.0.0", () => {
      console.log(`[backend] http://127.0.0.1:${port}`);
      console.log("[backend] database search_system_db");
    });
  })
  .catch((error) => {
    console.error("[backend] 啟動失敗", error);
    process.exit(1);
  });
