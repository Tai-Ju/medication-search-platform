const mongoose = require("mongoose");

const SEARCH_SYSTEM_DB_NAME = process.env.SEARCH_SYSTEM_DB_NAME || "search_system_db";
const APP_DB_NAME = process.env.APP_DB_NAME || SEARCH_SYSTEM_DB_NAME;
const LOINC_DB_NAME = process.env.LOINC_DB_NAME || SEARCH_SYSTEM_DB_NAME;

function getConnectionInfo() {
  return {
    actualDbName: mongoose.connection?.db?.databaseName || "",
    readyState: mongoose.connection.readyState,
    uriHost: "127.0.0.1:27018",
  };
}

async function connectDb() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error("缺少 MONGO_URI，請確認 backend/.env");
  }

  await mongoose.connect(uri, { dbName: SEARCH_SYSTEM_DB_NAME });
  return mongoose.connection.db;
}

function getDb() {
  if (!mongoose.connection.db) {
    const error = new Error("資料庫尚未連線");
    error.statusCode = 503;
    throw error;
  }
  return mongoose.connection.db;
}

module.exports = {
  SEARCH_SYSTEM_DB_NAME,
  APP_DB_NAME,
  LOINC_DB_NAME,
  getConnectionInfo,
  connectDb,
  getDb,
};
