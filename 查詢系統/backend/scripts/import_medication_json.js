/**
 * 匯入藥物 JSON 資料到 search_system_db。
 *
 * 用法：
 *   cd backend
 *   npm run db:import-medication
 *
 * 預設讀取：
 *   backend/database/imports/search_system_db.Medication_DB.medication_item.json
 *   backend/database/imports/search_system_db.Medication_DB.medication_coding.json
 *   backend/database/imports/search_system_db.Medication_DB.atc_code.json
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const {
  DEFAULT_SEARCH_SYSTEM_DB,
  MEDICATION_COLLECTIONS,
  SYSTEM_COLLECTIONS,
} = require('../src/constants/collections');

const RAW_MONGO_URI = process.env.MONGO_URI;
const DB_NAME = process.env.SEARCH_SYSTEM_DB_NAME || DEFAULT_SEARCH_SYSTEM_DB;
const IMPORT_DIR = path.resolve(__dirname, '../database/imports');

const FILES = [
  {
    label: 'medication item',
    file: 'search_system_db.Medication_DB.medication_item.json',
    collection: MEDICATION_COLLECTIONS.MEDICATIONS,
  },
  {
    label: 'medication coding',
    file: 'search_system_db.Medication_DB.medication_coding.json',
    collection: MEDICATION_COLLECTIONS.MEDICATION_CODINGS,
  },
  {
    label: 'ATC code',
    file: 'search_system_db.Medication_DB.atc_code.json',
    collection: MEDICATION_COLLECTIONS.ATC_CODES,
  },
];

function normalizeMongoUri(uri) {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol === 'mongodb:' || parsed.protocol === 'mongodb+srv:') {
      parsed.pathname = '/';
      return parsed.toString();
    }
  } catch (_) {
    // keep raw URI
  }
  return uri;
}

function reviveMongoTypes(value) {
  if (Array.isArray(value)) return value.map(reviveMongoTypes);
  if (!value || typeof value !== 'object') return value;

  const keys = Object.keys(value);
  if (keys.length === 1 && value.$oid) {
    try {
      return new mongoose.Types.ObjectId(value.$oid);
    } catch (_) {
      return value.$oid;
    }
  }
  if (keys.length === 1 && value.$date) return new Date(value.$date);

  const out = {};
  for (const [key, nested] of Object.entries(value)) out[key] = reviveMongoTypes(nested);
  return out;
}

function readJsonArray(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Import file not found: ${filePath}`);
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) {
    throw new Error(`Import file must be a JSON array: ${filePath}`);
  }
  return reviveMongoTypes(data);
}

async function createIndexes(db) {
  const item = db.collection(MEDICATION_COLLECTIONS.MEDICATIONS);
  await item.createIndex({ nhi_code: 1 });
  await item.createIndex({ atc_code: 1 });
  await item.createIndex({ name_zh: 1 });
  await item.createIndex({ name_en: 1 });
  await item.createIndex({ ingredient: 1 });
  await item.createIndex({ manufacturer: 1 });
  await item.createIndex({ vendor: 1 });

  const coding = db.collection(MEDICATION_COLLECTIONS.MEDICATION_CODINGS);
  await coding.createIndex({ nhi_code: 1 });
  await coding.createIndex({ code_system: 1, code: 1 });

  const atc = db.collection(MEDICATION_COLLECTIONS.ATC_CODES);
  await atc.createIndex({ atc_code: 1 });
  await atc.createIndex({ parent_code: 1 });
  await atc.createIndex({ level: 1 });
}

async function insertImportLog(db, records) {
  await db.collection(SYSTEM_COLLECTIONS.IMPORT_LOGS).insertOne({
    source: 'medication_json_upload',
    collections: records,
    createdAt: new Date(),
  });
}

async function main() {
  if (!RAW_MONGO_URI) {
    console.error('[MEDICATION IMPORT] MONGO_URI is required. Please set it in backend/.env');
    process.exit(1);
  }

  await mongoose.connect(normalizeMongoUri(RAW_MONGO_URI), { dbName: DB_NAME });
  const db = mongoose.connection.db;
  const logs = [];

  console.log(`[MEDICATION IMPORT] connected: ${DB_NAME}`);

  for (const cfg of FILES) {
    const filePath = path.join(IMPORT_DIR, cfg.file);
    console.log(`[READ] ${cfg.file}`);
    const docs = readJsonArray(filePath);
    const col = db.collection(cfg.collection);
    await col.deleteMany({});
    if (docs.length) {
      await col.insertMany(docs, { ordered: false });
    }
    logs.push({ collection: cfg.collection, file: cfg.file, count: docs.length });
    console.log(`[DONE] ${cfg.collection}: ${docs.length} docs`);
  }

  await createIndexes(db);
  await insertImportLog(db, logs);
  console.log('[MEDICATION IMPORT] done');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[MEDICATION IMPORT] failed:', err);
  try {
    await mongoose.disconnect();
  } catch (_) {
    // ignore
  }
  process.exit(1);
});
