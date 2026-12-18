/**
 * 把藥物字典的 CSV 和 WHO Excel 再寫進 search_system_db。
 *
 *   medication_dictionary.csv      → Medication_DB.medication_dictionary
 *   medication_license_atc.csv     → Medication_DB.medication_license_atc
 *   medication_rxnorm_map.csv      → Medication_DB.medication_rxnorm_map（2026-12-11 加）
 *   gov_rawdata/36_2.csv           → Medication_DB.fda_license
 *   gov_rawdata/41_2.csv           → Medication_DB.fda_atc
 *   gov_rawdata/43_2.csv           → Medication_DB.fda_ingredient
 *   who_atc/atc_ddd_index_*.xlsx   → Medication_DB.who_atc
 *
 * 用法（在 backend 資料夾）：
 *   node scripts/sync_dictionary_csv.js --dry     只數筆數，不寫入
 *   node scripts/sync_dictionary_csv.js           檔案有變才換表，並記下資料基準日
 *   node scripts/sync_dictionary_csv.js --force   不管檔案有沒有變，都重寫
 *
 * 每天 06:10 由「藥物字典同步MongoDB」這個工作排程執行。
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");
const ExcelJS = require("exceljs");

const DICT_ROOT = path.resolve(__dirname, "../../../藥物字典");
const DB_NAME = process.env.SEARCH_SYSTEM_DB_NAME || "search_system_db";
const LOG_FILE = path.join(__dirname, "../logs/sync_dictionary.log");
const VERSION_ID = "medication";

const CSV_JOBS = [
  {
    file: "medication_dictionary.csv",
    collection: "Medication_DB.medication_dictionary",
    indexes: [{ nhi_code: 1 }, { license_no: 1 }],
  },
  {
    file: "medication_license_atc.csv",
    collection: "Medication_DB.medication_license_atc",
    indexes: [{ license_no: 1 }, { atc_code: 1 }],
  },
  {
    file: "medication_rxnorm_map.csv",
    collection: "Medication_DB.medication_rxnorm_map",
    indexes: [{ nhi_code: 1 }, { license_no: 1 }],
  },
  {
    file: path.join("gov_rawdata", "36_2.csv"),
    collection: "Medication_DB.fda_license",
    indexes: [{ 許可證字號: 1 }],
  },
  {
    file: path.join("gov_rawdata", "41_2.csv"),
    collection: "Medication_DB.fda_atc",
    indexes: [{ 許可證字號: 1 }, { 代碼: 1 }],
  },
  {
    file: path.join("gov_rawdata", "43_2.csv"),
    collection: "Medication_DB.fda_ingredient",
    indexes: [{ 許可證字號: 1 }, { 成分代碼: 1 }],
  },
];

function parseArgs(argv) {
  return { dry: argv.includes("--dry"), force: argv.includes("--force") };
}

function logLine(text) {
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${text}\n`);
  console.log(text);
}

function localDate(ms) {
  const date = new Date(ms);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      if (field.endsWith("\r")) field = field.slice(0, -1);
      row.push(field);
      field = "";
      if (!(row.length === 1 && row[0] === "")) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  if (field.length || row.length) {
    if (field.endsWith("\r")) field = field.slice(0, -1);
    row.push(field);
    if (!(row.length === 1 && row[0] === "")) rows.push(row);
  }
  return rows;
}

function readTable(filePath) {
  const text = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const rows = parseCsv(text);
  if (!rows.length) throw new Error(`${filePath} 是空的`);
  const headers = rows[0].map((name) => name.trim());
  const docs = [];
  for (let i = 1; i < rows.length; i += 1) {
    const values = rows[i];
    if (values.length === 1 && values[0] === "") continue;
    if (values.length !== headers.length) {
      throw new Error(`${filePath} 第 ${i + 1} 列有 ${values.length} 欄，表頭是 ${headers.length} 欄`);
    }
    const doc = {};
    headers.forEach((name, index) => {
      doc[name] = values[index];
    });
    docs.push(doc);
  }
  return docs;
}

function latestWhoFile() {
  const dir = path.join(DICT_ROOT, "who_atc");
  const names = fs.readdirSync(dir).filter((name) => /^atc_ddd_index_.*\.xlsx$/i.test(name));
  if (!names.length) throw new Error(`找不到 WHO Excel：${dir}`);
  const ranked = names.map((name) => {
    const full = path.join(dir, name);
    return { full, mtime: fs.statSync(full).mtimeMs };
  }).sort((a, b) => a.mtime - b.mtime);
  return ranked[ranked.length - 1].full;
}

async function readWho(filePath) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(filePath);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error(`${filePath} 沒有工作表`);
  const headerRow = sheet.getRow(1);
  const headers = [];
  for (let col = 1; col <= headerRow.cellCount; col += 1) {
    const name = String(headerRow.getCell(col).text || "").trim();
    if (name) headers.push({ col, name });
  }
  const docs = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const doc = {};
    let any = false;
    headers.forEach(({ col, name }) => {
      const value = String(row.getCell(col).text || "").trim();
      doc[name] = value;
      if (value) any = true;
    });
    if (any) docs.push(doc);
  });
  return docs;
}

async function replaceCollection(db, name, docs, indexes) {
  const staging = `${name}__next`;
  const existing = await db.listCollections({ name: staging }).toArray();
  if (existing.length) await db.collection(staging).drop();
  const col = db.collection(staging);
  for (let i = 0; i < docs.length; i += 1000) {
    await col.insertMany(docs.slice(i, i + 1000), { ordered: false });
  }
  for (const spec of indexes) await col.createIndex(spec);
  await col.rename(name, { dropTarget: true });
}

function fileStamp(filePath) {
  return `${path.basename(filePath)}:${fs.statSync(filePath).mtimeMs}`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(DICT_ROOT)) throw new Error(`找不到藥物字典：${DICT_ROOT}`);
  const whoFile = latestWhoFile();
  const sources = CSV_JOBS.map((job) => path.join(DICT_ROOT, job.file)).concat(whoFile);
  const signature = sources.map(fileStamp).join("|");
  const asOf = localDate(Math.max(...sources.map((file) => fs.statSync(file).mtimeMs)));
  const whoMatch = path.basename(whoFile).match(/atc_ddd_index_(\d{4}-\d{2}-\d{2})_/);
  const whoAsOf = whoMatch ? whoMatch[1] : "";

  const client = new MongoClient(process.env.MONGO_URI);
  await client.connect();
  const db = client.db(DB_NAME);
  const previous = await db.collection("System_DB.data_version").findOne({ _id: VERSION_ID });
  if (!args.dry && !args.force && previous && previous.signature === signature) {
    logLine(`[skip] 檔案沒有變，資料基準日 ${previous.asOf}`);
    await client.close();
    return;
  }

  const summary = [];
  for (const job of CSV_JOBS) {
    const filePath = path.join(DICT_ROOT, job.file);
    const docs = readTable(filePath);
    const before = await db.collection(job.collection).countDocuments();
    logLine(`${job.collection}　CSV ${docs.length}　目前 ${before}`);
    if (!args.dry) await replaceCollection(db, job.collection, docs, job.indexes);
    summary.push({ collection: job.collection, rows: docs.length, before });
  }

  const whoDocs = await readWho(whoFile);
  const whoBefore = await db.collection("Medication_DB.who_atc").countDocuments();
  logLine(`Medication_DB.who_atc　Excel ${whoDocs.length}　目前 ${whoBefore}　${path.basename(whoFile)}`);
  if (!args.dry) {
    await replaceCollection(db, "Medication_DB.who_atc", whoDocs, [{ ATC代碼: 1 }]);
  }
  summary.push({ collection: "Medication_DB.who_atc", rows: whoDocs.length, before: whoBefore });

  if (!args.dry) {
    const syncedAt = new Date();
    await db.collection("System_DB.data_version").updateOne(
      { _id: VERSION_ID },
      {
        $set: {
          asOf,
          whoAsOf,
          syncedAt,
          signature,
          sourceFile: path.basename(whoFile),
          counts: summary,
        },
      },
      { upsert: true },
    );
    await db.collection("System_DB.import_logs").insertOne({
      source: "sync_dictionary_csv",
      finished_at: syncedAt,
      asOf,
      whoAsOf,
      counts: summary,
    });
    logLine(`[written] 資料基準日 ${asOf}，WHO ${whoAsOf || "未標日期"}`);
  } else {
    logLine(`[dry] 沒有寫入。資料基準日會是 ${asOf}`);
  }
  await client.close();
}

main().catch((err) => {
  logLine(`[error] ${err.message}`);
  process.exit(1);
});
