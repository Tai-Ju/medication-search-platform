/**
 * Copy old auth users from medical_db.users to search_system_db.USER_DB.users.
 *
 * Usage:
 *   cd backend
 *   node scripts/migrate_auth_users_to_search_system_db.js
 */
require("dotenv").config();
const mongoose = require("mongoose");

const RAW_MONGO_URI = process.env.MONGO_URI;
const TARGET_DB = process.env.SEARCH_SYSTEM_DB_NAME || "search_system_db";
const SOURCE_DB = process.env.OLD_AUTH_DB_NAME || "medical_db";
const SOURCE_COLLECTION = process.env.OLD_AUTH_USERS_COLLECTION || "users";
const TARGET_COLLECTION = "USER_DB.users";

if (!RAW_MONGO_URI) {
  console.error("MONGO_URI is required in backend/.env");
  process.exit(1);
}

function normalizeMongoUri(uri) {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === "mongodb:" || parsed.protocol === "mongodb+srv:") {
      parsed.pathname = "/";
      return parsed.toString();
    }
  } catch (_) {}
  return uri;
}

async function main() {
  await mongoose.connect(normalizeMongoUri(RAW_MONGO_URI), { dbName: TARGET_DB });
  const client = mongoose.connection.getClient?.() || mongoose.connection.client;

  const source = client.db(SOURCE_DB).collection(SOURCE_COLLECTION);
  const target = client.db(TARGET_DB).collection(TARGET_COLLECTION);

  await target.createIndex({ username: 1 }, { unique: true });

  const users = await source.find({}).toArray();
  if (!users.length) {
    console.log(`[AUTH MIGRATE] No users found in ${SOURCE_DB}.${SOURCE_COLLECTION}`);
    return;
  }

  let copied = 0;
  let skipped = 0;

  for (const user of users) {
    const { _id, ...userWithoutId } = user;
    const result = await target.updateOne(
      { username: user.username },
      { $setOnInsert: userWithoutId },
      { upsert: true }
    );

    if (result.upsertedCount) copied += 1;
    else skipped += 1;
  }

  console.log(`[AUTH MIGRATE] copied=${copied}, skipped=${skipped}`);
  console.log(`[AUTH MIGRATE] from ${SOURCE_DB}.${SOURCE_COLLECTION}`);
  console.log(`[AUTH MIGRATE] to   ${TARGET_DB}.${TARGET_COLLECTION}`);
}

main()
  .catch((err) => {
    console.error("[AUTH MIGRATE] failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
