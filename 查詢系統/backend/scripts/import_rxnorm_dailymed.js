/**
 * 把 RxNorm 與 DailyMed 加進 search_system_db。
 *
 * 做兩件事：
 *   1. RxNorm：用台灣藥品實際用到的 ATC 第 5 層代碼，
 *      以 /rxcui.json?idtype=ATC 查出 RxCUI，再讀名稱與 TTY。
 *      → Medication_DB.rxnorm_atc_map   一列 = 一個 ATC 對到一個 RxCUI
 *   2. DailyMed：用上一步得到的 RxNorm 成分名稱，查 DailyMed 美國仿單（SPL），
 *      記下仿單數量和前幾份仿單的 setid、標題、連結。
 *      → Medication_DB.dailymed_spl     一列 = 一個 RxCUI
 *
 * 用法（在 backend 資料夾）：
 *   node scripts/import_rxnorm_dailymed.js                    兩步都做
 *   node scripts/import_rxnorm_dailymed.js --step rxnorm      只做 RxNorm
 *   node scripts/import_rxnorm_dailymed.js --step dailymed    只做 DailyMed（要先做過 RxNorm）
 *   node scripts/import_rxnorm_dailymed.js --limit 20         只跑前 20 筆，先試
 *   node scripts/import_rxnorm_dailymed.js --refresh          已經查過的也重查
 *
 * 中斷後重跑會從沒查過的地方接著做。
 *
 * 資料來源與授權：
 *   - RxNorm / RxClass API（https://rxnav.nlm.nih.gov/REST）免授權、免 API key，
 *     NLM 限制每個 IP 每秒 20 次；本程式每秒約 8 次。
 *   - DailyMed API v2（https://dailymed.nlm.nih.gov/dailymed/services/v2）公開。
 *   - 使用 RxNorm 的產品，NLM 要求註明：
 *     "This product uses publicly available data courtesy of the U.S. National Library of Medicine (NLM)..."
 */

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });
const { MongoClient } = require("mongodb");

const MONGO_URI = process.env.MONGO_URI;
const DB_NAME = process.env.SEARCH_SYSTEM_DB_NAME || "search_system_db";

const COL = {
  DICTIONARY: "Medication_DB.medication_dictionary",
  LICENSE_ATC: "Medication_DB.medication_license_atc",
  WHO_ATC: "Medication_DB.who_atc",
  RXNORM_ATC_MAP: "Medication_DB.rxnorm_atc_map",
  DAILYMED_SPL: "Medication_DB.dailymed_spl",
  IMPORT_LOGS: "System_DB.import_logs",
};

const RXNAV = "https://rxnav.nlm.nih.gov/REST";
const DAILYMED = "https://dailymed.nlm.nih.gov/dailymed/services/v2";
const DELAY_MS = 125; // 約每秒 8 次
const ATC5 = /^[A-Z]\d{2}[A-Z]{2}\d{2}$/;

// ---------- 參數 ----------
function parseArgs(argv) {
  const args = { step: "all", limit: 0, refresh: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--step") args.step = String(argv[++i] || "all");
    else if (a === "--limit") args.limit = Number(argv[++i] || 0);
    else if (a === "--refresh") args.refresh = true;
  }
  if (!["all", "rxnorm", "dailymed"].includes(args.step)) {
    throw new Error(`--step 只能是 all、rxnorm、dailymed，收到：${args.step}`);
  }
  return args;
}

// ---------- 網路 ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries = 4) {
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (res.status === 404) return null;
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`HTTP ${res.status}`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return text ? JSON.parse(text) : null;
    } catch (err) {
      if (attempt === tries) throw new Error(`${url} 失敗：${err.message}`);
      await sleep(1000 * attempt * attempt);
    }
  }
  return null;
}

function progress(label, done, total) {
  if (done === total || done % 50 === 0) {
    console.log(`[${label}] ${done}/${total}`);
  }
}

// ---------- 取得台灣藥品用到的 ATC 第 5 層 ----------
async function collectAtcCodes(db) {
  const codes = new Set();

  const licenseAtc = await db.collection(COL.LICENSE_ATC)
    .find({}, { projection: { atc_code: 1 } }).toArray();
  licenseAtc.forEach((d) => {
    const c = String(d.atc_code || "").trim().toUpperCase();
    if (ATC5.test(c)) codes.add(c);
  });

  const dict = await db.collection(COL.DICTIONARY)
    .find({}, { projection: { nhi_atc: 1, fda_atc_primary: 1, fda_atc_secondary: 1 } }).toArray();
  dict.forEach((d) => {
    [d.nhi_atc, d.fda_atc_primary, d.fda_atc_secondary].forEach((v) => {
      String(v || "").split(/[;,|\s]+/).forEach((c) => {
        const code = c.trim().toUpperCase();
        if (ATC5.test(code)) codes.add(code);
      });
    });
  });

  if (codes.size === 0) {
    console.log("[ATC] 字典表沒有讀到 ATC，改用 WHO ATC 第 5 層全部代碼");
    const who = await db.collection(COL.WHO_ATC).find({}).toArray();
    who.forEach((d) => {
      const c = String(d["ATC代碼"] || "").trim().toUpperCase();
      if (ATC5.test(c)) codes.add(c);
    });
  }

  return [...codes].sort();
}

// ---------- 步驟 1：RxNorm ----------
function parseClassMembers(json) {
  const list = json?.drugMemberGroup?.drugMember || [];
  return list
    .map((m) => m.minConcept || {})
    .filter((c) => c.rxcui)
    .map((c) => ({ rxcui: String(c.rxcui), name: c.name || "", tty: c.tty || "" }));
}

function parseAtcRxcuis(json) {
  const ids = json?.idGroup?.rxnormId;
  if (!Array.isArray(ids)) return [];
  return ids.map((id) => String(id)).filter(Boolean);
}

async function lookupAtcMembers(atc) {
  const found = await getJson(`${RXNAV}/rxcui.json?idtype=ATC&id=${encodeURIComponent(atc)}`);
  await sleep(DELAY_MS);
  const ids = parseAtcRxcuis(found);
  const members = [];
  for (const rxcui of ids) {
    const props = await getJson(`${RXNAV}/rxcui/${encodeURIComponent(rxcui)}/properties.json`);
    await sleep(DELAY_MS);
    const info = props?.properties || {};
    members.push({
      rxcui,
      name: info.name || "",
      tty: info.tty || "",
    });
  }
  return members;
}

async function stepRxnorm(db, args) {
  const col = db.collection(COL.RXNORM_ATC_MAP);
  await col.createIndex({ atc_code: 1 });
  await col.createIndex({ rxcui: 1 });

  const version = await getJson(`${RXNAV}/version.json`);
  const rxnormVersion = version?.version || "";
  console.log(`[RxNorm] 版本：${rxnormVersion || "（未取得）"}`);

  let atcCodes = await collectAtcCodes(db);
  console.log(`[RxNorm] 台灣藥品用到的 ATC 第 5 層：${atcCodes.length} 個`);

  if (!args.refresh) {
    const done = new Set(await col.distinct("atc_code"));
    atcCodes = atcCodes.filter((c) => !done.has(c));
    console.log(`[RxNorm] 還沒查過的：${atcCodes.length} 個`);
  }
  if (args.limit > 0) atcCodes = atcCodes.slice(0, args.limit);

  let matched = 0;
  let notFound = 0;
  let rows = 0;

  for (let i = 0; i < atcCodes.length; i += 1) {
    const atc = atcCodes[i];
    const members = await lookupAtcMembers(atc);
    const now = new Date();

    await col.deleteMany({ atc_code: atc });
    if (members.length === 0) {
      notFound += 1;
      await col.insertOne({
        _id: `${atc}|none`,
        atc_code: atc,
        rxcui: null,
        rxnorm_name: null,
        tty: null,
        status: "not_found",
        source: "RxNorm ATC",
        rxnorm_version: rxnormVersion,
        fetched_at: now,
      });
    } else {
      matched += 1;
      const docs = members.map((m) => ({
        _id: `${atc}|${m.rxcui}`,
        atc_code: atc,
        rxcui: m.rxcui,
        rxnorm_name: m.name,
        tty: m.tty, // IN 成分、PIN 精確成分（鹽類）、MIN 複方成分
        status: "matched",
        source: "RxNorm ATC",
        rxnorm_version: rxnormVersion,
        fetched_at: now,
      }));
      rows += docs.length;
      await col.insertMany(docs);
    }

    progress("RxNorm", i + 1, atcCodes.length);
  }

  const summary = { atc_queried: atcCodes.length, atc_matched: matched, atc_not_found: notFound, rows };
  console.log(`[RxNorm] 完成：${JSON.stringify(summary)}`);
  return { rxnorm_version: rxnormVersion, ...summary };
}

// ---------- 步驟 2：DailyMed ----------
async function stepDailymed(db, args) {
  const mapCol = db.collection(COL.RXNORM_ATC_MAP);
  const col = db.collection(COL.DAILYMED_SPL);
  await col.createIndex({ ingredient: 1 });

  const concepts = await mapCol.aggregate([
    { $match: { status: "matched", tty: { $in: ["IN", "PIN"] } } },
    { $group: { _id: "$rxcui", name: { $first: "$rxnorm_name" }, atc_codes: { $addToSet: "$atc_code" } } },
    { $sort: { name: 1 } },
  ]).toArray();
  console.log(`[DailyMed] 要查的 RxNorm 成分：${concepts.length} 個`);
  if (concepts.length === 0) {
    console.log("[DailyMed] 沒有 RxNorm 成分可查，請先跑 --step rxnorm");
    return { queried: 0 };
  }

  let todo = concepts;
  if (!args.refresh) {
    const done = new Set(await col.distinct("_id"));
    todo = concepts.filter((c) => !done.has(c._id));
    console.log(`[DailyMed] 還沒查過的：${todo.length} 個`);
  }
  if (args.limit > 0) todo = todo.slice(0, args.limit);

  let withLabels = 0;
  for (let i = 0; i < todo.length; i += 1) {
    const c = todo[i];
    const url = `${DAILYMED}/spls.json?drug_name=${encodeURIComponent(c.name)}&name_type=g&pagesize=5`;
    const json = await getJson(url);
    const total = Number(json?.metadata?.total_elements || 0);
    const samples = (json?.data || []).map((d) => ({
      setid: d.setid,
      title: d.title,
      published_date: d.published_date,
      url: `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${d.setid}`,
    }));
    if (total > 0) withLabels += 1;

    await col.replaceOne(
      { _id: c._id },
      {
        _id: c._id,
        rxcui: c._id,
        ingredient: c.name,
        atc_codes: c.atc_codes.sort(),
        total_labels: total,
        samples,
        search_url: `https://dailymed.nlm.nih.gov/dailymed/search.cfm?labeltype=all&query=${encodeURIComponent(c.name)}`,
        source: "DailyMed API v2",
        fetched_at: new Date(),
      },
      { upsert: true },
    );

    progress("DailyMed", i + 1, todo.length);
    await sleep(DELAY_MS);
  }

  const summary = { queried: todo.length, with_labels: withLabels };
  console.log(`[DailyMed] 完成：${JSON.stringify(summary)}`);
  return summary;
}

// ---------- 主程式 ----------
async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!MONGO_URI) throw new Error("缺少 MONGO_URI，請確認 backend/.env");
  if (typeof fetch !== "function") throw new Error("需要 Node.js 18 以上（內建 fetch）");

  const client = new MongoClient(MONGO_URI);
  await client.connect();
  const db = client.db(DB_NAME);
  console.log(`[連線] ${DB_NAME}`);

  const startedAt = new Date();
  const result = {};
  try {
    if (args.step === "all" || args.step === "rxnorm") result.rxnorm = await stepRxnorm(db, args);
    if (args.step === "all" || args.step === "dailymed") result.dailymed = await stepDailymed(db, args);

    await db.collection(COL.IMPORT_LOGS).insertOne({
      source: "rxnorm_dailymed_api",
      collections: [COL.RXNORM_ATC_MAP, COL.DAILYMED_SPL],
      options: args,
      result,
      startedAt,
      createdAt: new Date(),
    });
    console.log("[完成] 已寫入 System_DB.import_logs");
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error("[失敗]", err.message);
    process.exit(1);
  });
}

module.exports = { parseClassMembers, parseAtcRxcuis, parseArgs, ATC5 };
