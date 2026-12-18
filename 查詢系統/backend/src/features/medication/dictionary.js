/**
 * 用藥查詢平台的主檔：藥物字典（Tony 的 medication_dictionary，88,135 列）。
 * 12/11 系統檢視的共識：主檔改用字典，含沒在用的健保藥與自費藥。
 *
 * 啟動後第一次查詢時把字典讀進記憶體，之後查詢、篩選、計數都在記憶體做。
 * 每分鐘最多看一次 System_DB.data_version，排程同步過字典就重新載入。
 *
 * 每一列的網址代碼（key）：有健保代碼用健保代碼，沒有就用許可證字號。
 */
const fs = require("fs");
const path = require("path");
const { getDb } = require("../../config/db");
const { loadWhoIndex } = require("./whoAtc");

const DICT_COLLECTION = "Medication_DB.medication_dictionary";
const RXNORM_COLLECTION = "Medication_DB.medication_rxnorm_map";
const RXNORM_CSV = path.resolve(__dirname, "../../../../../藥物字典/medication_rxnorm_map.csv");
const RECHECK_MS = 60 * 1000;

// 記憶體只放查詢和列表要用的欄位；適應症、仿單等長文字在詳細頁才向 MongoDB 讀
const LIST_FIELDS = [
  "nhi_code", "nhi_code_type", "license_no", "license_status", "nhi_status",
  "fda_atc_primary", "fda_atc_primary_name", "fda_atc_secondary", "nhi_atc",
  "name_zh", "name_en", "nhi_name_zh", "nhi_name_en", "license_type",
  "dosage_form", "nhi_dosage_form", "main_ingredient", "nhi_ingredient",
  "drug_class", "nhi_category", "license_valid_until", "applicant", "manufacturers",
  "nhi_price", "nhi_last_paid_start", "nhi_last_paid_end",
];
const LIST_PROJECTION = Object.fromEntries([["_id", 0], ...LIST_FIELDS.map((f) => [f, 1])]);

async function loadFullRow(key, row) {
  const db = getDb();
  const filter = row.d.nhi_code ? { nhi_code: row.d.nhi_code } : { license_no: row.d.license_no, nhi_code: { $in: ["", null] } };
  const doc = await db.collection(DICT_COLLECTION).findOne(filter, { projection: { _id: 0 } });
  return doc || row.d;
}

let store = null;
let loading = null;
let lastCheck = 0;

const LICENSE_LABEL = {
  active: "許可證有效",
  cancelled: "許可證已註銷",
  expired: "許可證過期",
  revoked: "許可證廢止",
  no_license: "無許可證",
};
const NHI_LABEL = {
  paid: "健保給付中",
  not_paid: "健保未給付",
  not_listed: "非健保品項",
};
const RXNORM_LABEL = {
  scd_matched: "已對到臨床藥品 SCD",
  ingredient_only: "只對到成分",
  partial_ingredient: "部分成分對到",
  no_match: "尚未對到 RxNorm",
  "": "尚未對到 RxNorm",
};

function routeOf(form) {
  const f = String(form || "");
  if (!f) return "其他";
  if (/原料|試劑|空膠囊|衛生材料/.test(f)) return "其他";
  if (/注射|透析|輸注|點滴/.test(f)) return "注射";
  if (/吸入|噴霧|噴液|點眼|眼|耳|鼻|外用|乳膏|軟膏|凝膠|乳液|貼|膠布|栓|陰道|洗|漱|塗|皮膚|乳劑|擦/.test(f)) return "外用";
  return "口服";
}

function lower(...parts) {
  return parts.filter(Boolean).join(" ").toLowerCase();
}

// 簡單的 CSV 讀法，只在 MongoDB 還沒有 RxNorm 表時用
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 1; } else quoted = false;
      } else field += c;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") {
      row.push(field.replace(/\r$/, "")); field = "";
      if (!(row.length === 1 && row[0] === "")) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field || row.length) { row.push(field.replace(/\r$/, "")); rows.push(row); }
  const headers = (rows.shift() || []).map((h) => h.trim());
  return rows.map((values) => Object.fromEntries(headers.map((h, i) => [h, values[i] || ""])));
}

async function loadRxnorm(db) {
  const exists = await db.listCollections({ name: RXNORM_COLLECTION }).toArray();
  if (exists.length) {
    return { rows: await db.collection(RXNORM_COLLECTION).find({}, { projection: { _id: 0 } }).toArray(), source: "mongodb" };
  }
  if (fs.existsSync(RXNORM_CSV)) {
    return { rows: parseCsv(fs.readFileSync(RXNORM_CSV, "utf8").replace(/^﻿/, "")), source: "csv" };
  }
  return { rows: [], source: "none" };
}

async function readVersion(db) {
  const doc = await db.collection("System_DB.data_version").findOne({ _id: "medication" });
  return doc ? `${doc.asOf || ""}|${doc.syncedAt ? new Date(doc.syncedAt).getTime() : ""}` : "";
}

async function build() {
  const db = getDb();
  const version = await readVersion(db);
  const [docs, rx, who] = await Promise.all([
    db.collection(DICT_COLLECTION).find({}, { projection: LIST_PROJECTION }).toArray(),
    loadRxnorm(db),
    loadWhoIndex(),
  ]);

  const rxByNhi = new Map();
  for (const r of rx.rows) if (r.nhi_code) rxByNhi.set(r.nhi_code, r);

  const rows = [];
  const byKey = new Map();
  const byLicense = new Map();
  const byAtc = new Map();
  const forms = new Map();

  for (const d of docs) {
    const key = d.nhi_code || d.license_no;
    if (!key || byKey.has(key)) continue;
    const atc = (d.fda_atc_primary || d.nhi_atc || "").trim().toUpperCase();
    const form = d.dosage_form || d.nhi_dosage_form || "";
    const r = rxByNhi.get(d.nhi_code);
    const whoName = who.byCode.get(atc)?.name || "";
    // R22：查詢、分類樹與學術部 Excel 一樣比對三個來源的 ATC（食藥署主要 ATC、健保 ATC、食藥署次要 ATC）
    const atcs = [...new Set([d.fda_atc_primary, d.nhi_atc, ...String(d.fda_atc_secondary || "").split(/[;,、\s]+/)]
      .map((x) => String(x || "").trim().toUpperCase())
      .filter((x) => /^[A-Z]\d{2}/.test(x)))];
    const row = {
      key,
      d,
      atc,
      atcs,
      atcName: d.fda_atc_primary_name || whoName,
      form,
      route: routeOf(form),
      rx: r || null,
      rxStatus: r ? r.rxnorm_status || "no_match" : "",
      price: Number(d.nhi_price) || 0,
      h: {
        name: lower(d.name_zh, d.name_en, d.nhi_name_zh, d.nhi_name_en),
        ing: lower(d.main_ingredient, d.nhi_ingredient, d.fda_atc_primary_name, whoName),
        atc: lower(atc, d.nhi_atc, d.fda_atc_secondary),
        nhi: lower(d.nhi_code),
        lic: lower(d.license_no),
        vendor: lower(d.applicant, d.manufacturers),
      },
    };
    row.h.all = Object.values(row.h).join(" ");
    rows.push(row);
    byKey.set(key, row);
    if (d.license_no) {
      const list = byLicense.get(d.license_no) || [];
      list.push(row);
      byLicense.set(d.license_no, list);
    }
    if (atc) {
      const list = byAtc.get(atc) || [];
      list.push(row);
      byAtc.set(atc, list);
    }
    forms.set(form, (forms.get(form) || 0) + 1);
  }

  // ATC 每一層的筆數（全部、許可證有效）
  const atcCount = new Map();
  for (const row of rows) {
    if (!row.atcs.length) continue;
    const seen = new Set();
    for (const a of row.atcs) [a.slice(0, 1), a.slice(0, 3), a.slice(0, 4), a.slice(0, 5), a].forEach((c) => seen.add(c));
    for (const code of seen) {
      if (!code) continue;
      const c = atcCount.get(code) || { all: 0, active: 0, paid: 0 };
      c.all += 1;
      if (row.d.license_status === "active") c.active += 1;
      if (row.d.nhi_status === "paid") c.paid += 1;
      atcCount.set(code, c);
    }
  }

  const s = {
    version,
    loadedAt: new Date(),
    rows,
    byKey,
    byLicense,
    byAtc,
    atcCount,
    who,
    rxSource: rx.source,
    forms: [...forms.entries()].filter(([f]) => f).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count, route: routeOf(name) })),
  };
  console.log(`[medication] 字典載入 ${rows.length} 列，RxNorm ${rx.rows.length} 列（${rx.source}）`);
  return s;
}

async function getStore() {
  if (store && Date.now() - lastCheck > RECHECK_MS && !loading) {
    lastCheck = Date.now();
    try {
      const version = await readVersion(getDb());
      if (version !== store.version) {
        loading = build().then((next) => { store = next; }).finally(() => { loading = null; });
      }
    } catch (error) {
      console.error("[medication] 檢查資料版本失敗", error.message);
    }
  }
  if (store) return store;
  if (!loading) {
    loading = build().then((next) => { store = next; lastCheck = Date.now(); }).finally(() => { loading = null; });
  }
  await loading;
  return store;
}

module.exports = { getStore, loadFullRow, routeOf, LICENSE_LABEL, NHI_LABEL, RXNORM_LABEL };
