const path = require("path");
const fs = require("fs");
const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/auth");
const searchRoutes = require("./routes/search.routes");
const mappingRoutes = require("./routes/mapping.routes");
const treeRoutes = require("./routes/tree.routes");
const favoriteRoutes = require("./routes/favorite.routes");
const icdFhirRoutes = require("./features/fhir/routes/icdFhir.routes");
const medicationFhirRoutes = require("./features/fhir/routes/medicationFhir.routes");
const metaRoutes = require("./routes/meta.routes");
const medicationRoutes = require("./routes/medication.routes");
const mongoose = require("mongoose");
const { SEARCH_SYSTEM_DB_NAME, APP_DB_NAME, LOINC_DB_NAME, getConnectionInfo } = require("./config/db");
const { USERS_COLLECTION } = require("./constants/collections");

const app = express();

function allowOrigin(origin, callback) {
  if (!origin) return callback(null, true);
  const extra = String(process.env.CORS_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  let host = "";
  try {
    host = new URL(origin).hostname;
  } catch (_error) {
    return callback(null, false);
  }
  const local = host === "localhost" || host === "127.0.0.1";
  // 部署後前端和後端同一個網址，瀏覽器不會跨來源；這裡只管開發時的 5173
  const sameHost = extra.includes("*");
  return callback(null, local || sameHost || extra.includes(origin));
}

app.use(cors({
  origin: allowOrigin,
  credentials: true,
  exposedHeaders: ["Content-Disposition", "X-Export-Count"],
}));

app.use(express.json({ limit: "5mb" }));

app.use("/api/auth", authRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/mapping", mappingRoutes);
app.use("/api/tree", treeRoutes);
app.use("/api/favorites", favoriteRoutes);
app.use("/api/fhir", icdFhirRoutes);
app.use("/api/fhir", medicationFhirRoutes);
app.use("/api/meta", metaRoutes);
app.use("/api/medication", medicationRoutes);

// 部署：frontend\dist 存在時，同一個埠也提供查詢畫面（http://<這台電腦的 IP>:8603/）
const FRONTEND_DIST = path.resolve(__dirname, "../../frontend/dist");
const hasFrontend = () => fs.existsSync(path.join(FRONTEND_DIST, "index.html"));

app.get("/", (req, res, next) => {
  if (hasFrontend()) return next();
  res.type("html").send(`<!doctype html>
<meta charset="utf-8">
<title>查詢系統後端</title>
<body style="font-family:sans-serif;line-height:1.6;padding:32px">
<h1>查詢系統後端</h1>
<p>這個網址只負責提供資料。看到這頁，表示後端已經啟動。</p>
<p>還沒有建置前端（frontend\\dist）。開發時查詢畫面請開 <a href="http://localhost:5173/">http://localhost:5173/</a></p>
</body>`);
});

app.get("/api/debug/db", (req, res) => {
  const connection = getConnectionInfo();
  res.json({
    ok: true,
    actualDbName: connection.actualDbName,
    dbName: SEARCH_SYSTEM_DB_NAME,
    appDbName: APP_DB_NAME,
    loincDbName: LOINC_DB_NAME,
    authCollection: USERS_COLLECTION,
    expectedAuthNamespace: `${SEARCH_SYSTEM_DB_NAME}.${USERS_COLLECTION}`,
    mongooseReadyState: mongoose.connection.readyState,
    message:
      connection.actualDbName === SEARCH_SYSTEM_DB_NAME
        ? "目前後端已連到 search_system_db"
        : "目前後端可能不是新版，請停止舊後端後重新啟動",
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    message: "Backend is running",
    dbName: SEARCH_SYSTEM_DB_NAME,
    appDbName: APP_DB_NAME,
    loincDbName: LOINC_DB_NAME,
    connection: getConnectionInfo(),
    time: new Date().toISOString(),
  });
});

app.use("/api", (req, res) => res.status(404).json({ message: "沒有這個 API" }));

app.use(express.static(FRONTEND_DIST, { index: false, maxAge: "1h" }));
app.get(/^\/(?!api\/).*/, (req, res, next) => {
  if (!hasFrontend()) return next();
  res.setHeader("Cache-Control", "no-cache");
  return res.sendFile(path.join(FRONTEND_DIST, "index.html"));
});

app.use((err, req, res, next) => {
  console.error("Server error:", err);
  const statusCode = Number(err.statusCode || 500);
  return res.status(statusCode).json({
    message: err.message || "伺服器發生錯誤",
    detail: err.message,
    code: err.code || "INTERNAL_SERVER_ERROR",
  });
});

module.exports = app;
