/**
 * 初始化 search_system_db 新版 MongoDB 架構
 *
 * 用法：
 *   cd backend
 *   npm run db:init
 *
 * 會建立：
 *   ICD_DB.ICD9 / ICD_DB.ICD10 / ICD_DB.ICD11 / ...
 *   Loinc_DB.loinc_terms / Loinc_DB.loinc_tree_nodes / ...
 *   Medication_DB.medications / USER_DB.users / USER_DB.favorites / ...
 */

require('dotenv').config();
const mongoose = require('mongoose');
const {
  DEFAULT_SEARCH_SYSTEM_DB,
  COLLECTION_GROUPS,
  ALL_COLLECTIONS,
  ICD_COLLECTIONS,
  LOINC_COLLECTIONS,
  MEDICATION_COLLECTIONS,
  USER_COLLECTIONS,
  QUERY_HISTORY_COLLECTIONS,
  SYSTEM_COLLECTIONS,
} = require('../src/constants/collections');

const RAW_MONGO_URI = process.env.MONGO_URI;
// 初始化工具也固定建立 search_system_db。
// 不再吃 APP_DB_NAME / LOINC_DB_NAME，避免誤建 舊資料庫。
const DB_NAME = process.env.SEARCH_SYSTEM_DB_NAME || DEFAULT_SEARCH_SYSTEM_DB;

if (!RAW_MONGO_URI) {
  console.error('[DB INIT] MONGO_URI is required. Please set it in backend/.env');
  process.exit(1);
}


function normalizeMongoUri(uri) {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === 'mongodb:' || parsed.protocol === 'mongodb+srv:') {
      const dbNameFromUri = parsed.pathname.replace(/^\//, '');
      if (dbNameFromUri && dbNameFromUri !== DB_NAME) {
        console.warn(`[DB INIT] MONGO_URI database "${dbNameFromUri}" ignored; using "${DB_NAME}"`);
      }
      parsed.pathname = '/';
      return parsed.toString();
    }
  } catch (_) {
    // keep raw URI
  }
  return uri;
}

const MONGO_URI = normalizeMongoUri(RAW_MONGO_URI);

async function ensureCollection(db, collectionName) {
  const exists = await db.listCollections({ name: collectionName }, { nameOnly: true }).hasNext();
  if (!exists) {
    await db.createCollection(collectionName);
    console.log(`[CREATE] ${collectionName}`);
    return;
  }
  console.log(`[SKIP]   ${collectionName} already exists`);
}

async function safeCreateIndex(db, collectionName, indexSpec, options = {}) {
  try {
    await db.collection(collectionName).createIndex(indexSpec, options);
    console.log(`[INDEX]  ${collectionName} ${JSON.stringify(indexSpec)}`);
  } catch (err) {
    console.warn(`[WARN]   index failed: ${collectionName} ${JSON.stringify(indexSpec)} - ${err.message}`);
  }
}

async function ensureIndexes(db) {
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD9, { code: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD9, { parent: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD9, { type: 1 });

  await safeCreateIndex(db, ICD_COLLECTIONS.ICD10, { code: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD10, { parent: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD10, { type: 1 });

  await safeCreateIndex(db, ICD_COLLECTIONS.ICD11, { code: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD11, { node_id: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD11, { parent_node_id: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD11, { type: 1 });

  await safeCreateIndex(db, ICD_COLLECTIONS.ICD_9_10_11, { icd9: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD_9_10_11, { icd10: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.ICD_9_10_11, { icd11: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.MAP_ICD9_TO_ICD10, { icd9: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.MAP_ICD9_TO_ICD10, { icd10: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.MAP_ICD10_TO_ICD11, { icd10: 1 });
  await safeCreateIndex(db, ICD_COLLECTIONS.MAP_ICD10_TO_ICD11, { icd11: 1 });

  await safeCreateIndex(db, LOINC_COLLECTIONS.TERMS, { loinc_num: 1 });
  await safeCreateIndex(db, LOINC_COLLECTIONS.TERMS, { LOINC_NUM: 1 });
  await safeCreateIndex(db, LOINC_COLLECTIONS.TERMS, { class: 1 });
  await safeCreateIndex(db, LOINC_COLLECTIONS.TERMS, { system: 1 });
  await safeCreateIndex(db, LOINC_COLLECTIONS.TREE_NODES, { tree_type: 1, parent_key: 1 });
  await safeCreateIndex(db, LOINC_COLLECTIONS.TREE_NODES, { tree_type: 1, node_key: 1 });
  await safeCreateIndex(db, LOINC_COLLECTIONS.TERM_PATHS, { tree_type: 1, loinc_num: 1 });
  await safeCreateIndex(db, LOINC_COLLECTIONS.PARTS, { part_number: 1 });

  await safeCreateIndex(db, MEDICATION_COLLECTIONS.MEDICATIONS, { code: 1 });
  await safeCreateIndex(db, MEDICATION_COLLECTIONS.MEDICATIONS, { atc_code: 1 });
  await safeCreateIndex(db, MEDICATION_COLLECTIONS.MEDICATION_CODINGS, { code: 1 });
  await safeCreateIndex(db, MEDICATION_COLLECTIONS.ATC_CODES, { code: 1 });

  await safeCreateIndex(db, USER_COLLECTIONS.USERS, { username: 1 }, { unique: true });
  await safeCreateIndex(db, USER_COLLECTIONS.FAVORITES, { userId: 1, codeSystem: 1, code: 1 });

  await safeCreateIndex(db, QUERY_HISTORY_COLLECTIONS.QUERY_HISTORIES, { userId: 1, createdAt: -1 });
  await safeCreateIndex(db, QUERY_HISTORY_COLLECTIONS.QUERY_HISTORIES, { keyword: 1 });

  await safeCreateIndex(db, SYSTEM_COLLECTIONS.IMPORT_LOGS, { source: 1, createdAt: -1 });
}

async function insertDesignMeta(db) {
  const meta = db.collection('_database_classifications');
  await meta.createIndex({ group: 1 }, { unique: true });

  for (const [group, collections] of Object.entries(COLLECTION_GROUPS)) {
    await meta.updateOne(
      { group },
      {
        $set: {
          group,
          collections,
          updatedAt: new Date(),
        },
        $setOnInsert: { createdAt: new Date() },
      },
      { upsert: true },
    );
  }

  console.log('[META]   _database_classifications updated');
}

async function main() {
  await mongoose.connect(MONGO_URI, { dbName: DB_NAME });
  const db = mongoose.connection.db;

  console.log(`[DB INIT] connected: ${DB_NAME}`);

  for (const collectionName of ALL_COLLECTIONS) {
    await ensureCollection(db, collectionName);
  }

  await insertDesignMeta(db);
  await ensureIndexes(db);

  console.log('[DB INIT] done');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[DB INIT] failed:', err);
  try {
    await mongoose.disconnect();
  } catch (_) {
    // ignore disconnect error
  }
  process.exit(1);
});
