/**
 * 用藥查詢平台的查詢邏輯：搜尋、ATC 分類樹、詳細頁、匯出、開單檢查。
 * 資料來自 dictionary.js 的記憶體主檔。
 */
const os = require("os");
const ExcelJS = require("exceljs");
const { getStore, loadFullRow, LICENSE_LABEL, NHI_LABEL, RXNORM_LABEL } = require("./dictionary");
const { whoExtra } = require("./whoAtc");
const expr = require("./queryExpr");

const FIELDS = ["all", "name", "ing", "atc", "nhi", "lic", "vendor"];
const PAGE_MAX = 200;
const EXPORT_MAX = 20000;

function bool(value, fallback = false) {
  if (value === undefined || value === null || value === "") return fallback;
  return value === true || value === "1" || value === "true" || value === 1;
}

function summary(row) {
  const d = row.d;
  return {
    key: row.key,
    nhi_code: d.nhi_code || "",
    license_no: d.license_no || "",
    name_zh: d.name_zh || d.nhi_name_zh || "",
    name_en: d.name_en || d.nhi_name_en || "",
    ingredient: d.nhi_ingredient || d.main_ingredient || "",
    atc: row.atc,
    atc_name: row.atcName,
    dosage_form: row.form,
    route: row.route,
    nhi_price: d.nhi_price || "",
    license_status: d.license_status || "",
    nhi_status: d.nhi_status || "",
    rxnorm_status: row.rxStatus,
    rxnorm_scd_rxcui: row.rx?.rxnorm_scd_rxcui || "",
    applicant: d.applicant || "",
  };
}

function parseQuery(q) {
  const keyword = String(q.q || q.keyword || "").trim();
  const field = FIELDS.includes(q.field) ? q.field : "all";
  // R05：進階查詢式，或搜尋框放多個 ATC（視為 OR）
  const list = expr.atcList(keyword);
  let tree = null;
  if (list) tree = expr.parse(list.map((c) => `${c}[ATC]`).join(" OR "));
  else if (expr.isAdvanced(keyword)) tree = expr.parse(keyword, field);
  return {
    keyword,
    field,
    tree,
    expression: tree ? expr.show(tree) : "",
    atc: String(q.atc || "").trim().toUpperCase(),
    onlyActive: bool(q.onlyActive, false),
    onlyPaid: bool(q.onlyPaid, false),
    form: String(q.form || "").trim(),
    route: String(q.route || "").trim(),
  };
}

// 原料藥、製劑原料排在成品藥後面
function isRawMaterial(row) {
  return /原料/.test(row.d.license_type || "") || /原料/.test(row.d.drug_class || "") || /原料/.test(row.form);
}

function score(row, tokens, keyword) {
  const k = keyword.toLowerCase();
  const d = row.d;
  let s = 0;
  if ((d.nhi_code || "").toLowerCase() === k || (d.license_no || "").toLowerCase() === k) s -= 100;
  if (row.atcs.some((a) => a.toLowerCase() === k)) s -= 60;
  if ((d.name_en || "").toLowerCase().startsWith(k) || (d.name_zh || "").startsWith(keyword)) s -= 15;
  if ((row.atcName || "").toLowerCase() === k) s -= 25;
  if (row.h.ing.startsWith(tokens[0] || "")) s -= 10;
  if (d.license_status === "active") s -= 30;
  if (d.nhi_status === "paid") s -= 20;
  if (isRawMaterial(row)) s += 40;
  return s;
}

function filterRows(store, query) {
  const tree = query.tree === undefined && query.keyword ? parseQuery(query).tree : query.tree;
  const tokens = tree ? expr.positiveTerms(tree) : query.keyword.toLowerCase().split(/\s+/).filter(Boolean);
  const out = [];
  for (const row of store.rows) {
    // R22：ATC 比對三個來源，和學術部 Excel 撈藥範圍一致
    if (query.atc && !row.atcs.some((a) => a.startsWith(query.atc))) continue;
    if (query.onlyActive && row.d.license_status !== "active") continue;
    if (query.onlyPaid && row.d.nhi_status !== "paid") continue;
    if (query.form && row.form !== query.form) continue;
    if (query.route && row.route !== query.route) continue;
    if (tree) {
      if (!expr.evaluate(tree, row)) continue;
    } else if (tokens.length) {
      const hay = row.h[query.field] || row.h.all;
      let ok = true;
      for (const t of tokens) if (!hay.includes(t)) { ok = false; break; }
      if (!ok) continue;
    }
    out.push(row);
  }
  if (tokens.length) {
    const scored = out.map((row) => ({ row, s: score(row, tokens, tree ? tokens[0] || "" : query.keyword) }));
    scored.sort((a, b) => a.s - b.s || a.row.key.localeCompare(b.row.key));
    return scored.map((x) => x.row);
  }
  out.sort((a, b) =>
    (a.d.license_status === "active" ? 0 : 1) - (b.d.license_status === "active" ? 0 : 1)
    || (a.d.nhi_status === "paid" ? 0 : 1) - (b.d.nhi_status === "paid" ? 0 : 1)
    || (isRawMaterial(a) ? 1 : 0) - (isRawMaterial(b) ? 1 : 0)
    || a.atc.localeCompare(b.atc)
    || a.key.localeCompare(b.key));
  return out;
}

async function search(q) {
  const store = await getStore();
  const query = parseQuery(q);
  if (!query.keyword && !query.atc && !query.form && !query.route && !query.onlyPaid) {
    return { total: 0, page: 1, pageSize: 0, items: [], query: { ...query, tree: undefined }, needInput: true };
  }
  const list = filterRows(store, query);
  // 「全選全部頁」：只回傳代碼與品名，最多 EXPORT_MAX 筆
  if (bool(q.keysOnly)) {
    return {
      total: list.length,
      capped: list.length > EXPORT_MAX,
      items: list.slice(0, EXPORT_MAX).map((r) => ({ key: r.key, name_zh: r.d.name_zh || r.d.nhi_name_zh || "", name_en: r.d.name_en || r.d.nhi_name_en || "" })),
    };
  }
  const pageSize = Math.min(Math.max(Number(q.pageSize) || 50, 1), PAGE_MAX);
  const page = Math.max(Number(q.page) || 1, 1);
  return {
    total: list.length,
    page,
    pageSize,
    items: list.slice((page - 1) * pageSize, page * pageSize).map(summary),
    query: { ...query, tree: undefined },
  };
}

// 這台電腦在公司內網的 IPv4，讓「複製連結」給出別人點得開的網址
function lanAddresses() {
  // 在 Docker 裡看到的是容器 IP，改用啟動時寫進 docker.env 的主機 IP
  const fromEnv = String(process.env.HOST_LAN_IPS || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (fromEnv.length) return fromEnv;
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list || []) {
      if (net.family === "IPv4" && !net.internal && !/^169\.254\./.test(net.address)) out.push(net.address);
    }
  }
  return out;
}

async function meta() {
  const store = await getStore();
  let active = 0;
  let paid = 0;
  let nhi = 0;
  for (const row of store.rows) {
    if (row.d.license_status === "active") active += 1;
    if (row.d.nhi_status === "paid") paid += 1;
    if (row.d.nhi_code) nhi += 1;
  }
  return {
    total: store.rows.length,
    active,
    paid,
    withNhiCode: nhi,
    withoutNhiCode: store.rows.length - nhi,
    forms: store.forms.slice(0, 80),
    routes: ["口服", "注射", "外用", "其他"],
    rxnormSource: store.rxSource,
    asOf: store.version.split("|")[0] || "",
    lanAddresses: lanAddresses(),
    port: Number(process.env.PORT || 8603),
    loadedAt: store.loadedAt,
  };
}

async function atcTree() {
  const store = await getStore();
  const nodes = [];
  for (const node of store.who.byCode.values()) {
    if (!node.level || node.level > 4) continue;
    const c = store.atcCount.get(node.code);
    nodes.push({
      code: node.code,
      name: node.name,
      level: node.level,
      parent: node.parent || "",
      count: c?.all || 0,
      active: c?.active || 0,
      paid: c?.paid || 0,
    });
  }
  nodes.sort((a, b) => a.code.localeCompare(b.code));
  return nodes;
}

function atcPath(store, atc) {
  if (!atc) return [];
  const codes = [atc.slice(0, 1), atc.slice(0, 3), atc.slice(0, 4), atc.slice(0, 5), atc]
    .filter((c, i, arr) => c && arr.indexOf(c) === i);
  return codes.map((code) => ({ code, name: store.who.byCode.get(code)?.name || "" }));
}

function splitUrls(value) {
  return String(value || "").split(/;+/).map((x) => x.trim()).filter((x) => /^https?:/i.test(x));
}

function findRow(store, code) {
  const c = String(code || "").trim();
  if (!c) return null;
  if (store.byKey.has(c)) return store.byKey.get(c);
  const upper = c.toUpperCase();
  if (store.byKey.has(upper)) return store.byKey.get(upper);
  const lic = store.byLicense.get(c);
  if (lic && lic.length) return lic.find((r) => !r.d.nhi_code) || lic[0];
  return null;
}

async function detail(code) {
  const store = await getStore();
  const row = findRow(store, code);
  if (!row) return null;
  const d = { ...row.d, ...(await loadFullRow(row.key, row)) };
  const whoNode = store.who.byCode.get(row.atc);
  const peersAll = (store.byAtc.get(row.atc) || []).filter((r) => r !== row);
  peersAll.sort((a, b) =>
    (a.d.license_status === "active" ? 0 : 1) - (b.d.license_status === "active" ? 0 : 1)
    || (a.d.nhi_status === "paid" ? 0 : 1) - (b.d.nhi_status === "paid" ? 0 : 1)
    || a.key.localeCompare(b.key));
  const sameLicense = d.license_no
    ? (store.byLicense.get(d.license_no) || []).filter((r) => r !== row).map(summary)
    : [];
  const rx = row.rx || {};
  const inNames = String(rx.rxnorm_in_name || "").split(";;");
  const inIds = String(rx.rxnorm_in_rxcui || "").split(";;");
  return {
    key: row.key,
    urlKey: d.nhi_code ? "健保代碼" : "許可證字號",
    ...summary(row),
    nhi_code_type: d.nhi_code_type || "",
    labels: {
      license: LICENSE_LABEL[d.license_status] || d.license_status || "",
      nhi: NHI_LABEL[d.nhi_status] || d.nhi_status || "",
      rxnorm: RXNORM_LABEL[row.rxStatus] || "",
    },
    basic: {
      license_type: d.license_type || "",
      license_valid_until: d.license_valid_until || "",
      license_issue_date: d.license_issue_date || "",
      cancel_status: d.cancel_status || "",
      cancel_date: d.cancel_date || "",
      cancel_reason: d.cancel_reason || "",
      package: String(d.package || "").replace(/;;/g, "、"),
      drug_class: d.drug_class || "",
      controlled_level: d.controlled_level || "",
      nhi_category: d.nhi_category || "",
      applicant: d.applicant || "",
      manufacturers: d.manufacturers || "",
      fda_updated: d.fda_updated || "",
      nhi_first_start: d.nhi_first_start || "",
      nhi_last_paid_start: d.nhi_last_paid_start || "",
      nhi_last_paid_end: d.nhi_last_paid_end || "",
    },
    ingredient_detail: {
      nhi_ingredient: d.nhi_ingredient || "",
      main_ingredient: String(d.main_ingredient || "").replace(/;;/g, "、"),
    },
    atc_path: atcPath(store, row.atc),
    atc_secondary: d.fda_atc_secondary || "",
    nhi_atc: d.nhi_atc || "",
    who: whoNode ? whoExtra(whoNode) : null,
    indication: d.indication || "",
    dosage_usage: d.dosage_usage || "",
    tw_label: {
      leaflet_url: d.leaflet_url || "",
      box_images: splitUrls(d.box_image_url),
      appearance: String(d.appearance || "").replace(/;;;/g, "／"),
      appearance_images: splitUrls(d.appearance_image_url),
    },
    rxnorm: {
      status: row.rxStatus,
      ingredients: inNames.map((n, i) => ({ name: n, rxcui: inIds[i] || "" })).filter((x) => x.name),
      scd_rxcui: rx.rxnorm_scd_rxcui || "",
      scd_name: rx.rxnorm_scd_name || "",
      review_reason: rx.review_reason || "",
    },
    same_atc: { total: peersAll.length, items: peersAll.slice(0, 20).map(summary) },
    same_license: sameLicense,
  };
}

async function suggest(prefix) {
  const store = await getStore();
  const k = String(prefix || "").trim().toLowerCase();
  if (k.length < 2) return [];
  const out = [];
  for (const row of store.rows) {
    if (row.d.license_status !== "active") continue;
    if (row.h.name.includes(k) || row.h.nhi.startsWith(k)) {
      out.push({ key: row.key, name_zh: row.d.name_zh, name_en: row.d.name_en });
      if (out.length >= 10) break;
    }
  }
  return out;
}

const EXPORT_COLUMNS = [
  ["網址代碼", 14, (r) => r.key],
  ["健保代碼", 13, (r) => r.d.nhi_code],
  ["許可證字號", 22, (r) => r.d.license_no],
  ["中文品名", 34, (r) => r.d.name_zh || r.d.nhi_name_zh],
  ["英文品名", 40, (r) => r.d.name_en || r.d.nhi_name_en],
  ["成分含量（健保）", 36, (r) => r.d.nhi_ingredient],
  ["主成分（食藥署）", 30, (r) => String(r.d.main_ingredient || "").replace(/;;/g, "、")],
  ["ATC", 10, (r) => r.atc],
  ["ATC 名稱", 24, (r) => r.atcName],
  ["劑型", 14, (r) => r.form],
  ["給藥途徑", 8, (r) => r.route],
  ["健保價（元）", 10, (r) => (r.d.nhi_price === "" || r.d.nhi_price === undefined ? "" : Number(r.d.nhi_price))],
  ["健保狀態", 12, (r) => NHI_LABEL[r.d.nhi_status] || r.d.nhi_status],
  ["健保最近給付起", 13, (r) => r.d.nhi_last_paid_start],
  ["健保最近給付迄", 13, (r) => r.d.nhi_last_paid_end],
  ["健保藥品分類", 14, (r) => r.d.nhi_category],
  ["許可證狀態", 12, (r) => LICENSE_LABEL[r.d.license_status] || r.d.license_status],
  ["許可證有效至", 12, (r) => r.d.license_valid_until],
  ["藥品類別", 18, (r) => r.d.drug_class],
  ["藥商", 26, (r) => r.d.applicant],
  ["製造廠", 30, (r) => r.d.manufacturers],
  ["RxNorm 狀態", 16, (r) => RXNORM_LABEL[r.rxStatus] || ""],
  ["RxNorm SCD", 11, (r) => r.rx?.rxnorm_scd_rxcui || ""],
  ["RxNorm SCD 名稱", 36, (r) => r.rx?.rxnorm_scd_name || ""],
  ["詳細頁網址", 46, (r, base) => (base ? `${base}/medication/${encodeURIComponent(r.key)}` : `/medication/${r.key}`)],
];

async function exportXlsx({ codes, query, baseUrl }) {
  const store = await getStore();
  let rows = [];
  if (Array.isArray(codes) && codes.length) {
    const seen = new Set();
    for (const c of codes.slice(0, EXPORT_MAX)) {
      const row = findRow(store, c);
      if (row && !seen.has(row.key)) { seen.add(row.key); rows.push(row); }
    }
  } else if (query) {
    rows = filterRows(store, parseQuery(query)).slice(0, EXPORT_MAX);
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = "用藥查詢平台";
  wb.created = new Date();
  const ws = wb.addWorksheet("藥品清單", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = EXPORT_COLUMNS.map(([header, width]) => ({ header, width }));
  for (const r of rows) ws.addRow(EXPORT_COLUMNS.map(([, , fn]) => fn(r, baseUrl) ?? ""));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2F6BF2" } };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: EXPORT_COLUMNS.length } };
  const urlCol = EXPORT_COLUMNS.length;
  ws.getColumn(urlCol).eachCell((cell, n) => {
    if (n > 1 && /^https?:/.test(String(cell.value))) {
      cell.value = { text: String(cell.value), hyperlink: String(cell.value) };
      cell.font = { color: { argb: "FF2F6BF2" }, underline: true };
    }
  });
  const info = wb.addWorksheet("說明");
  info.columns = [{ width: 16 }, { width: 80 }];
  info.addRow(["匯出時間", new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })]);
  info.addRow(["筆數", rows.length]);
  info.addRow(["資料來源", "藥物字典（食藥署許可證＋健保藥品＋WHO ATC＋RxNorm 對照）"]);
  info.addRow(["資料更新至", store.version.split("|")[0] || ""]);
  if (query && !(codes && codes.length)) info.addRow(["查詢條件", JSON.stringify({ ...parseQuery(query), tree: undefined })]);
  info.addRow(["注意", "RxNorm 對照為名稱比對結果，臨床使用前請以仿單與藥師審核為準。"]);
  return { buffer: await wb.xlsx.writeBuffer(), count: rows.length };
}

/** 開單畫面串接：同一張處方的重複與未對映提示（依 ATC 第 4 層與第 5 層） */
async function checkOrder(codes) {
  const store = await getStore();
  const items = [];
  const notFound = [];
  for (const c of codes || []) {
    const row = findRow(store, c);
    if (row) items.push(row);
    else notFound.push(c);
  }
  const groups = (len) => {
    const map = new Map();
    for (const r of items) {
      if (!r.atc || r.atc.length < len) continue;
      const k = r.atc.slice(0, len);
      const list = map.get(k) || [];
      list.push(r);
      map.set(k, list);
    }
    return [...map.entries()].filter(([, list]) => list.length > 1);
  };
  const sameIngredient = groups(7).map(([atc, list]) => ({
    level: 5, atc, name: store.who.byCode.get(atc)?.name || "", keys: list.map((r) => r.key),
  }));
  const ingSet = new Set(sameIngredient.flatMap((g) => g.keys));
  const sameClass = groups(5)
    .map(([atc, list]) => ({ level: 4, atc, name: store.who.byCode.get(atc)?.name || "", keys: list.map((r) => r.key) }))
    .filter((g) => g.keys.some((k) => !ingSet.has(k)) || g.keys.length > 2);
  return {
    items: items.map(summary),
    notFound,
    duplicates: [...sameIngredient, ...sameClass],
    unmapped: items.filter((r) => !r.rxStatus || r.rxStatus === "no_match").map((r) => r.key),
    inactive: items.filter((r) => r.d.license_status !== "active").map((r) => r.key),
    note: "依 WHO ATC 比對，僅供提示，不是臨床判斷。",
  };
}

module.exports = { filterRows: (store, q) => filterRows(store, q), parseQuery, search, meta, atcTree, detail, exportXlsx, checkOrder, suggest, findRow };
