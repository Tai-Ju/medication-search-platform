/**
 * 中藥（健保署「中藥用藥品項表」單方、複方）。
 * 來源頁：https://www.nhi.gov.tw/ch/cp-14300-03585-2467-1.html（xlsx，健保署不定期更新）
 * 檔案放在 合併/中藥/（update_tcm.py 下載，或人工下載），後端偵測到新檔就自動匯入 Medication_DB.tcm_item。
 * TW Core 對應 CodeSystem：https://twcore.mohw.gov.tw/ig/twcore/CodeSystem/nhi-medication-ch-herb-tw
 */
const fs = require("fs");
const path = require("path");
const ExcelJS = require("exceljs");
const { getDb } = require("../../config/db");

const PAGE = "https://www.nhi.gov.tw/ch/cp-14300-03585-2467-1.html";
// 合併\中藥：健保署原檔（檔名「單方(115.12.01更新).xlsx」「複方(…)」）。update_tcm.py 每天檢查並下載新版到這裡
const RAW_DIR = path.resolve(__dirname, "../../../../../中藥");
const COLLECTION = "Medication_DB.tcm_item";
let cache = null;
const VERSION_ID = "tcm";

function cellText(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((x) => x.text).join("");
    if (v.text !== undefined) return String(v.text);
    if (v.result !== undefined) return String(v.result);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v).replace(/\s+/g, " ").trim();
}

async function parseSheet(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const out = [];
  let headers = null;
  for (const ws of wb.worksheets) {
    ws.eachRow({ includeEmpty: false }, (row) => {
      const vals = row.values.slice(1).map(cellText);
      if (!headers) {
        if (vals.some((v) => /代碼|代號/.test(v)) && vals.filter(Boolean).length >= 3) headers = vals.map((v, i) => v || `欄${i + 1}`);
        return;
      }
      if (!vals.some(Boolean)) return;
      if (vals.join("") === headers.join("")) return;
      const doc = {};
      headers.forEach((h, i) => { doc[h] = vals[i] || ""; });
      out.push(doc);
    });
    if (headers) break;
  }
  return { headers: headers || [], rows: out };
}

function pick(doc, patterns) {
  for (const p of patterns) {
    const key = Object.keys(doc).find((k) => p.test(k));
    if (key && doc[key]) return doc[key];
  }
  return "";
}

// 民國年 1140509 / 891211 → 2025-05-09
function rocDate(v) {
  const t = String(v || "").replace(/\D/g, "");
  if (t.length < 6 || t.length > 7) return "";
  const y = Number(t.slice(0, t.length - 4)) + 1911;
  return `${y}-${t.slice(-4, -2)}-${t.slice(-2)}`;
}

function cleanName(text) {
  return String(text || "")
    .replace(/[“”〝〞‟ˮ＂″]/g, '"')
    .replace(/\u3000/g, " ").replace(/\s+/g, " ").trim();
}

// 品名開頭有引號、沒有結尾引號時（例：“復旦木通濃縮細粒），用已知廠牌或製造廠名稱的開頭字去掉廠牌
let knownBrands = new Set();
function splitBrand(name, manufacturer) {
  const n = cleanName(name);
  const closed = n.match(/^"([^"]{1,8})"\s*(.*)$/);
  if (closed) return { brand: closed[1], rest: closed[2] };
  const quoted = n.startsWith('"');
  const body = quoted ? n.slice(1) : n;
  if (!quoted) {
    // 沒有引號的廠牌（例：順天堂地榆炭）：只在製造廠名稱也含這個廠牌時去掉
    const b = [...knownBrands].sort((x, y) => y.length - x.length)
      .find((x) => body.startsWith(x) && body.length > x.length + 1 && String(manufacturer || "").includes(x));
    return b ? { brand: b, rest: body.slice(b.length).trim() } : { brand: "", rest: n };
  }
  const brands = [...knownBrands].sort((a, b) => b.length - a.length);
  const hit = brands.find((b) => body.startsWith(b));
  if (hit) return { brand: hit, rest: body.slice(hit.length).replace(/^"\s*/, "") };
  const m = String(manufacturer || "");
  for (let len = 4; len >= 2; len -= 1) {
    if (m && body.startsWith(m.slice(0, len))) return { brand: body.slice(0, len), rest: body.slice(len) };
  }
  return { brand: "", rest: body };
}

// 單方沒有「藥材名」欄：從品名去掉廠牌與劑型字尾，留下藥材名。例："順天堂"紅耆濃縮顆粒 → 紅耆
const FORM_SUFFIX = /(濃縮)?(細粒|顆粒|散|錠|膠囊|丸|膏|粉|液|飲片|細粒劑|顆粒劑|散劑|錠劑)$/;
function herbName(rest) {
  let n = String(rest || "").replace(/[（(][^）)]*[）)]\s*$/, "").trim();
  for (let i = 0; i < 3; i += 1) n = n.replace(FORM_SUFFIX, "").trim();
  return n;
}

function normalize(doc, kind) {
  const code = pick(doc, [/藥品代碼|健保代碼|藥品代號/]).replace(/\s/g, "").toUpperCase();
  const name = cleanName(pick(doc, [/藥品名稱|中文名稱|品名/]));
  const manufacturer = cleanName(pick(doc, [/製造廠|藥商|廠商/]));
  const { brand, rest } = splitBrand(name, manufacturer);
  const delisted = rocDate(pick(doc, [/不再收載/]));
  const today = new Date().toISOString().slice(0, 10);
  return {
    code,
    kind, // 單方 or 複方
    // 只有開頭引號、沒有結尾引號的品名（例：“牛標加味逍遙散…），顯示時拿掉孤立的引號
    name_zh: /^"[^"]*$/.test(name) ? name.slice(1) : name,
    brand,
    dosage_form: cleanName(pick(doc, [/劑型/])),
    base_name: kind === "複方" ? cleanName(pick(doc, [/^方名/])) : herbName(rest),
    efficacy: kind === "複方" ? cleanName(pick(doc, [/效能/])) : "",
    manufacturer,
    license_date: rocDate(pick(doc, [/發證/])),
    listed: rocDate(pick(doc, [/^收載/])),
    delisted,
    note: cleanName(pick(doc, [/備註/])),
    status: delisted && delisted <= today ? "inactive" : "active",
    raw: doc,
  };
}

/**
 * 從 藥物字典/gov_rawdata/tcm/ 匯入：檔名含「單方」「複方」的 .xlsx，各取最新的一份。
 * 檔案請從健保署頁面下載（PAGE），放進這個資料夾，再按平台上的「重新匯入」。
 */
function updateDateOf(name) {
  const m = name.match(/(\d{2,3})\.(\d{1,2})\.(\d{1,2})\s*更新/);
  return m ? `${Number(m[1]) + 1911}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : "";
}

function latestFile(kind) {
  if (!fs.existsSync(RAW_DIR)) return null;
  const files = fs.readdirSync(RAW_DIR)
    .filter((n) => n.includes(kind) && /\.xlsx$/i.test(n) && !n.startsWith("~$"))
    .map((n) => {
      const full = path.join(RAW_DIR, n);
      return { n, full, t: fs.statSync(full).mtimeMs, nhi: updateDateOf(n) };
    })
    .sort((x, y) => (y.nhi || "").localeCompare(x.nhi || "") || y.t - x.t);
  return files[0] || null;
}

function folderSignature() {
  return ["複方", "單方"].map((k) => { const f = latestFile(k); return f ? `${f.n}:${f.t}` : "-"; }).join("|");
}

async function refresh() {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  const docs = [];
  const info = {};
  const missing = [];
  const sheets = [];
  for (const kind of ["複方", "單方"]) {
    const f = latestFile(kind);
    if (!f) { missing.push(kind); continue; }
    const { headers, rows } = await parseSheet(fs.readFileSync(f.full));
    info[kind] = { file: f.n, nhiUpdated: f.nhi, fileTime: new Date(f.t), headers, rows: rows.length };
    sheets.push([kind, rows]);
  }
  knownBrands = new Set();
  for (const [, rows] of sheets) {
    for (const r of rows) {
      const m = cleanName(pick(r, [/藥品名稱/])).match(/^"([^"]{1,6})"/);
      if (m) knownBrands.add(m[1]);
    }
  }
  for (const [kind, rows] of sheets) {
    for (const r of rows) {
      const n = normalize(r, kind);
      if (n.code) docs.push(n);
    }
  }
  if (missing.length === 2) {
    const e = new Error(`還沒有中藥資料檔。請到健保署「中藥用藥品項表」（${PAGE}）下載單方、複方的 xlsx，放進 合併\\中藥\\ 再按一次。`);
    e.statusCode = 400;
    throw e;
  }
  const db = getDb();
  const staging = `${COLLECTION}__next`;
  if ((await db.listCollections({ name: staging }).toArray()).length) await db.collection(staging).drop();
  if (docs.length) {
    await db.collection(staging).insertMany(docs);
    await db.collection(staging).createIndex({ code: 1 });
    await db.collection(staging).rename(COLLECTION, { dropTarget: true });
  }
  const version = { _id: VERSION_ID, syncedAt: new Date(), count: docs.length, info, missing, signature: folderSignature() };
  await db.collection("System_DB.data_version").updateOne({ _id: VERSION_ID }, { $set: version }, { upsert: true });
  cache = null;
  return version;
}

let lastCheck = 0;
async function loadAll() {
  // 每分鐘最多看一次 合併\中藥：有新檔（update_tcm.py 下載的或人工放的）就自動重新匯入
  if (Date.now() - lastCheck > 60 * 1000) {
    lastCheck = Date.now();
    try {
      const sig = folderSignature();
      const v = await getDb().collection("System_DB.data_version").findOne({ _id: VERSION_ID });
      if (sig !== "-|-" && (!v || v.signature !== sig)) {
        console.log("[tcm] 合併\\中藥 有新檔，重新匯入");
        await refresh();
      }
    } catch (e) {
      console.error("[tcm] 自動匯入失敗", e.message);
    }
  }
  if (cache) return cache;
  const rows = await getDb().collection(COLLECTION).find({}, { projection: { _id: 0 } }).toArray();
  for (const r of rows) r.h = `${r.code} ${r.name_zh} ${r.base_name} ${r.efficacy} ${r.manufacturer} ${r.dosage_form}`.toLowerCase();
  cache = rows;
  return rows;
}

async function status() {
  const v = await getDb().collection("System_DB.data_version").findOne({ _id: VERSION_ID });
  const rows = await loadAll();
  return {
    count: rows.length,
    single: rows.filter((r) => r.kind === "單方").length,
    multi: rows.filter((r) => r.kind === "複方").length,
    syncedAt: v?.syncedAt || null,
    page: PAGE,
    folder: "合併\\中藥",
    active: rows.filter((r) => r.status === "active").length,
    info: v?.info || null,
    sample: rows.slice(0, 3).map(({ h, ...r }) => r),
  };
}

async function search({ q = "", kind = "", page = 1, pageSize = 50, active = "" }) {
  const onlyActive = active === "1";
  const rows = await loadAll();
  const tokens = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const list = rows.filter((r) => (!kind || r.kind === kind) && (!onlyActive || r.status === "active")
    && tokens.every((t) => r.h.includes(t)));
  const size = Math.min(Math.max(Number(pageSize) || 50, 1), 200);
  const p = Math.max(Number(page) || 1, 1);
  return {
    total: list.length,
    page: p,
    pageSize: size,
    items: list.slice((p - 1) * size, p * size).map(({ h, raw, ...r }) => r),
  };
}

async function item(code) {
  const rows = await loadAll();
  const c = String(code || "").toUpperCase();
  const row = rows.find((r) => r.code === c);
  if (!row) return null;
  const { h, ...rest } = row;
  // 同藥材／同基準方的其他廠牌
  const same = rows.filter((r) => r !== row && r.base_name && r.base_name === row.base_name && r.kind === row.kind)
    .slice(0, 30).map(({ h: _h, raw, ...r }) => r);
  return { ...rest, same };
}

async function saveUpload(kind, buffer) {
  if (!["單方", "複方"].includes(kind)) {
    const e = new Error("kind 要是 單方 或 複方");
    e.statusCode = 400;
    throw e;
  }
  const { headers, rows } = await parseSheet(buffer);
  if (!headers.length || !rows.length) {
    const e = new Error("讀不到表格（找不到含「代碼」的表頭列）。請確認是健保署中藥用藥品項表的 xlsx。");
    e.statusCode = 400;
    throw e;
  }
  fs.mkdirSync(RAW_DIR, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  fs.writeFileSync(path.join(RAW_DIR, `中藥用藥品項_${kind}_${stamp}.xlsx`), buffer);
  return refresh();
}

module.exports = { refresh, status, search, item, saveUpload, PAGE };
