/**
 * 學術部格式的「案號_藥品清單_YYYYMMDD.xlsx」。
 * 不自己重寫格式：呼叫藥物字典的 search_medication.run_case_list（IFR 藥品清單產生器用的同一支），
 * 所以輸出和 01.學術部門 交付檔一樣：input目錄、說明、各類別工作表、名稱不符排除，
 * 另外附 _medication.xlsx（送查的列）和 _藥物清單搜尋維護檔.xlsx，三個檔打包成 zip。
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");
const ExcelJS = require("exceljs");
const JSZip = require("jszip");
const { getStore } = require("./dictionary");

const SCRIPT = path.resolve(__dirname, "../../../scripts/python/case_export.py");
const WORK_ROOT = path.join(os.tmpdir(), "medication-platform-case");
const INPUT_COLUMNS = ["類別", "英文名稱", "ATC code", "健保代碼", "備註", "工作表名稱"];
const UPLOAD_EXT = [".docx", ".doc", ".xlsx", ".xls", ".csv", ".txt", ".pdf"];
const expr = require("./queryExpr");
const ATC_LIKE = /^[A-Z]\d{2}[A-Z0-9]{0,4}\*?$/i;
const MAX_ATC = 300;

let pythonCmd = null;

function tryPython(cmd, args) {
  const r = spawnSync(cmd, [...args, "-c", "import pandas, openpyxl, docx; import sys; print(sys.executable)"], {
    encoding: "utf8", windowsHide: true, timeout: 30000,
  });
  return r.status === 0 ? (r.stdout || "").trim() : "";
}

/** 找一個裝了 pandas、openpyxl、python-docx 的 Python 3 */
function findPython() {
  if (pythonCmd) return pythonCmd;
  const candidates = [];
  if (process.env.PYTHON_PATH) candidates.push([process.env.PYTHON_PATH, []]);
  if (process.platform === "win32") {
    candidates.push(["py", ["-3"]]);
    const local = path.join(process.env.LOCALAPPDATA || "", "Programs", "Python");
    try {
      for (const d of fs.readdirSync(local).filter((n) => /^Python3/i.test(n)).sort().reverse()) {
        candidates.push([path.join(local, d, "python.exe"), []]);
      }
    } catch { /* 沒有這個資料夾 */ }
    candidates.push(["python", []]);
  } else {
    candidates.push(["python3", []], ["python", []]);
  }
  for (const [cmd, args] of candidates) {
    const exe = tryPython(cmd, args);
    if (exe) {
      pythonCmd = exe;
      console.log(`[medication] 學術部格式匯出使用 Python：${exe}`);
      return exe;
    }
  }
  const err = new Error("找不到可用的 Python（要有 pandas、openpyxl、python-docx）。請在 backend\\.env 設定 PYTHON_PATH=python.exe 的完整路徑。");
  err.statusCode = 500;
  throw err;
}

function safeCase(text, fallback) {
  const c = String(text || "").replace(/[\\/:*?"<>|]/g, "").trim().slice(0, 40);
  return c || fallback;
}

function workDir() {
  const dir = path.join(WORK_ROOT, `${Date.now()}-${crypto.randomBytes(4).toString("hex")}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanOld() {
  try {
    for (const name of fs.readdirSync(WORK_ROOT)) {
      const p = path.join(WORK_ROOT, name);
      if (Date.now() - fs.statSync(p).mtimeMs > 6 * 3600 * 1000) fs.rmSync(p, { recursive: true, force: true });
    }
  } catch { /* 第一次還沒有資料夾 */ }
}

function runPython(input, caseNo, outDir, { name = "", preview = false } = {}) {
  const exe = findPython();
  const args = ["-X", "utf8", SCRIPT, "--input", input, "--case", caseNo, "--out", outDir];
  if (name) args.push("--name", name);
  if (preview) args.push("--preview");
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
    });
    let out = "";
    let err = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("產生藥品清單超過 5 分鐘，已停止。")); }, 5 * 60 * 1000);
    child.stdout.on("data", (b) => { out += b.toString("utf8"); });
    child.stderr.on("data", (b) => { err += b.toString("utf8"); });
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", () => {
      clearTimeout(timer);
      const last = out.trim().split(/\r?\n/).pop() || "";
      let result = null;
      try { result = JSON.parse(last); } catch { /* 不是 JSON */ }
      if (result && result.ok) return resolve({ ...result, log: out });
      const e = new Error(result?.message || (err.trim().split(/\r?\n/).slice(-3).join(" ") || "藥物字典執行失敗"));
      e.statusCode = result ? 400 : 500;
      return reject(e);
    });
  });
}

async function zipResult(result) {
  const zip = new JSZip();
  for (const p of [result.out, result.medication, result.maintenance]) {
    if (p && fs.existsSync(p)) zip.file(path.basename(p), fs.readFileSync(p));
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

/**
 * 把平台目前的查詢條件，轉成學術部「案件藥物清單」的列（匯入範例格式：類別／英文名稱／ATC code）。
 * 撈藥一律只看 ATC（三個來源），進階查詢式的 NOT 會變成「排除」。
 */
async function caseRowsFromQuery(query, filterRows, parseQuery) {
  const store = await getStore();
  const q = parseQuery(query);
  const whoName = (code) => store.who.byCode.get(code)?.name || "";
  if (!q.keyword && !q.atc) {
    const e = new Error("學術部格式要有關鍵字、查詢式或 ATC 分類。");
    e.statusCode = 400;
    throw e;
  }
  const notes = [];
  if (q.onlyActive) notes.push("只看許可證有效");
  if (q.onlyPaid) notes.push("只看健保給付中");
  if (q.form) notes.push(`劑型 ${q.form}`);
  if (q.route) notes.push(`途徑 ${q.route}`);
  const note = `用藥查詢平台匯出：${q.expression || q.keyword || q.atc}${notes.length ? `；平台篩選（只用來決定 ATC）：${notes.join("、")}` : ""}`;
  const row = (category, name, atcText) => ({ "類別": category, "英文名稱": name, "ATC code": atcText, "備註": note, "工作表名稱": category.slice(0, 31) });

  // 只點 ATC 分類，或關鍵字本身就是一個 ATC
  const single = q.keyword && !q.tree && expr.ATC_TOKEN.test(q.keyword) ? q.keyword.toUpperCase() : "";
  if (!q.keyword || single) {
    const code = (single || q.atc).replace(/\*+$/, "");
    const label = `${code} ${whoName(code)}`.trim();
    return { category: label, rows: [row(label, whoName(code) || code, code)] };
  }
  // 查詢式只有 ATC（含 OR、NOT）：一列，ATC code 寫成「A B 排除 C」
  const only = q.tree ? expr.atcOnly(q.tree) : null;
  if (only && !q.atc) {
    const text = `${only.include.join(" ")}${only.exclude.length ? ` 排除 ${only.exclude.join(" ")}` : ""}`;
    const label = q.expression.slice(0, 60);
    return { category: label, rows: [row(label, only.include.map((c) => whoName(c) || c).join(" / ").slice(0, 120), text)] };
  }
  // 其他關鍵字：用查到的藥品取得 ATC（三個來源），一個 ATC 一列
  const matched = filterRows(store, q);
  const atcs = [...new Set(matched.flatMap((r) => r.atcs))].filter((c) => !q.atc || c.startsWith(q.atc)).sort();
  if (!atcs.length) {
    const e = new Error("目前查到的藥品都沒有 ATC 代碼，學術部格式（依 ATC 撈取）無法產生。");
    e.statusCode = 400;
    throw e;
  }
  if (atcs.length > MAX_ATC) {
    const e = new Error(`目前條件對到 ${atcs.length} 個 ATC 代碼，太多了。請把關鍵字或篩選縮小一點。`);
    e.statusCode = 400;
    throw e;
  }
  const category = (q.expression || q.keyword).slice(0, 60);
  return { category, rows: atcs.map((code) => row(category, whoName(code) || code, code)) };
}

async function writeCaseList(rows, file) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("藥品清單");
  ws.addRow(INPUT_COLUMNS).font = { bold: true };
  for (const r of rows) ws.addRow(INPUT_COLUMNS.map((k) => r[k] || ""));
  [24, 30, 40, 18, 40, 24].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  await wb.xlsx.writeFile(file);
}

/** 目前條件 → 學術部格式 zip */
async function exportFromQuery({ query, caseNo }, filterRows, parseQuery) {
  cleanOld();
  const { rows, category } = await caseRowsFromQuery(query, filterRows, parseQuery);
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const c = safeCase(caseNo, `平台查詢_${stamp}`);
  const dir = workDir();
  const input = path.join(dir, `${c}_medication.xlsx`);
  await writeCaseList(rows, input);
  const result = await runPython(input, c, dir);
  return { buffer: await zipResult(result), case: result.case, category, atcCount: rows.length };
}

function badRequest(msg) {
  const e = new Error(msg);
  e.statusCode = 400;
  return e;
}

/** R06：把上傳檔或貼上的文字存成暫存檔 */
function saveInput(dir, { buffer, filename, text }) {
  if (text !== undefined && text !== null && String(text).trim()) {
    const input = path.join(dir, "paste.txt");
    fs.writeFileSync(input, String(text), "utf8");
    return input;
  }
  const ext = path.extname(filename || "").toLowerCase();
  if (!UPLOAD_EXT.includes(ext)) throw badRequest(`只收 ${UPLOAD_EXT.join("、")}，或直接貼上文字。`);
  if (!buffer || !buffer.length) throw badRequest("檔案是空的。");
  const input = path.join(dir, `upload${ext}`);
  fs.writeFileSync(input, buffer);
  return input;
}

function caseFromName(filename) {
  return (String(filename || "").match(/[A-Z]{2,4}\d{6}/) || [""])[0];
}

/** 上傳檔（IFR、Excel、CSV、TXT、PDF、舊版 Word／Excel）或貼上文字 → 學術部格式 zip */
async function exportFromUpload({ buffer, filename, caseNo, text }) {
  cleanOld();
  const dir = workDir();
  const input = saveInput(dir, { buffer, filename, text });
  const result = await runPython(input, safeCase(caseNo || caseFromName(filename), ""), dir, { name: filename || "貼上文字" });
  return { buffer: await zipResult(result), case: result.case };
}

/** R17：只解析，回傳每列的原文、系統解讀、狀態與健保藥品數，給 CM 確認 */
async function previewUpload({ buffer, filename, caseNo, text }) {
  cleanOld();
  const dir = workDir();
  const input = saveInput(dir, { buffer, filename, text });
  const { log, ...result } = await runPython(input, safeCase(caseNo || caseFromName(filename), ""), dir, { preview: true });
  return { ...result, source: filename || "貼上文字" };
}

/** R17：CM 在確認畫面改過的列 → 學術部格式 zip */
async function exportFromRows({ rows, caseNo, source }) {
  cleanOld();
  const list = (Array.isArray(rows) ? rows : []).slice(0, 2000).map((r) => {
    const out = {};
    for (const k of INPUT_COLUMNS) out[k] = String(r?.[k] ?? "").slice(0, 2000);
    return out;
  }).filter((r) => r["ATC code"].trim() || r["健保代碼"].trim());
  if (!list.length) throw badRequest("沒有要撈的列（每列至少要有 ATC code 或健保代碼）。");
  const dir = workDir();
  const c = safeCase(caseNo, "案件");
  const input = path.join(dir, `${c}_medication.xlsx`);
  await writeCaseList(list, input);
  const result = await runPython(input, c, dir, { name: source || "CM 確認畫面" });
  return { buffer: await zipResult(result), case: result.case };
}

module.exports = { exportFromQuery, exportFromUpload, previewUpload, exportFromRows, findPython, UPLOAD_EXT };
