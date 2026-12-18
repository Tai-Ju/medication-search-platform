/**
 * 獨立的藥品 API（12/11 系統檢視：藥品要獨立出一個 API）。
 *
 *   GET  /api/medication/meta              主檔筆數、劑型清單
 *   GET  /api/medication/atc-tree          WHO ATC 第 1–4 層與各層筆數
 *   GET  /api/medication/search            q, field, atc, onlyActive, onlyPaid, form, route, page, pageSize；keysOnly=1 回傳全部結果的代碼（全選全部頁）
 *   GET  /api/medication/suggest?q=        品名提示
 *   GET  /api/medication/item/:code        詳細資料，code 可以是健保代碼或許可證字號
 *   POST /api/medication/export            { codes: [...] } 或 { query: {...} }，回傳 Excel
 *   POST /api/medication/check             { codes: [...] } 開單畫面的重複／未對映提示
 *   POST /api/medication/export-academic   { query, caseNo } 學術部格式（藥品清單＋送查列＋維護檔，zip）
 *   POST /api/medication/case-file?name=&case=          上傳檔（.docx .doc .xlsx .xls .csv .txt .pdf），回傳學術部格式 zip
 *   POST /api/medication/case-file/preview?name=&case=  同上，只解析，回傳 CM 確認畫面用的 JSON
 *   POST /api/medication/case-text                      { text, caseNo, preview }：貼上文字
 *   POST /api/medication/case-rows                      { rows, caseNo, source }：CM 確認後的列，回傳 zip
 */
const express = require("express");
const { optionalAuth } = require("../middleware/auth");
const platform = require("../features/medication/platform");
const caseExport = require("../features/medication/caseExport");
const tcm = require("../features/medication/tcm");
const { requireAuth } = require("../middleware/auth");
const { recordHistory } = require("../services/history");

const router = express.Router();
router.use(optionalAuth);

function wrap(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (error) {
      console.error("medication api error:", error);
      res.status(500).json({ message: "藥品資料讀取失敗", detail: error.message });
    }
  };
}

function baseUrl(req) {
  const origin = String(req.headers.origin || "");
  if (/^https?:\/\//.test(origin) && !/:5173$/.test(origin)) return origin;
  return `${req.protocol}://${req.get("host")}`;
}

router.get("/meta", wrap(async (_req, res) => res.json(await platform.meta())));
router.get("/atc-tree", wrap(async (_req, res) => res.json({ data: await platform.atcTree() })));
router.get("/suggest", wrap(async (req, res) => res.json({ data: await platform.suggest(req.query.q) })));

router.get("/search", wrap(async (req, res) => {
  const result = await platform.search(req.query);
  if (result.query?.keyword && Number(req.query.page || 1) === 1 && !req.query.keysOnly) {
    recordHistory(req, "MEDICATION", result.query.keyword, result.query.field, result.total).catch(() => {});
  }
  res.json(result);
}));

router.get("/item/:code", wrap(async (req, res) => {
  const item = await platform.detail(decodeURIComponent(req.params.code));
  if (!item) return res.status(404).json({ message: "找不到這個藥品" });
  return res.json(item);
}));

router.post("/export", wrap(async (req, res) => {
  const { buffer, count } = await platform.exportXlsx({
    codes: req.body?.codes,
    query: req.body?.query,
    baseUrl: baseUrl(req),
  });
  if (!count) return res.status(400).json({ message: "沒有可匯出的藥品" });
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(`藥品清單_${stamp}_${count}筆.xlsx`)}`);
  res.setHeader("X-Export-Count", String(count));
  res.send(Buffer.from(buffer));
}));

function sendZip(res, name, buffer) {
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(name)}`);
  res.send(buffer);
}

function wrapStatus(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (error) {
      console.error("academic export error:", error);
      res.status(error.statusCode || 500).json({ message: error.message || "產生失敗" });
    }
  };
}

router.post("/export-academic", wrapStatus(async (req, res) => {
  const r = await caseExport.exportFromQuery(
    { query: req.body?.query || {}, caseNo: req.body?.caseNo },
    platform.filterRows, platform.parseQuery,
  );
  sendZip(res, `${r.case}_藥品清單.zip`, r.buffer);
}));

router.post(
  "/case-file",
  express.raw({ type: () => true, limit: "40mb" }),
  wrapStatus(async (req, res) => {
    const r = await caseExport.exportFromUpload({
      buffer: req.body,
      filename: String(req.query.name || ""),
      caseNo: String(req.query.case || ""),
    });
    sendZip(res, `${r.case}_藥品清單.zip`, r.buffer);
  }),
);

router.post(
  "/case-file/preview",
  express.raw({ type: () => true, limit: "40mb" }),
  wrapStatus(async (req, res) => {
    res.json(await caseExport.previewUpload({
      buffer: req.body,
      filename: String(req.query.name || ""),
      caseNo: String(req.query.case || ""),
    }));
  }),
);

router.post("/case-text", wrapStatus(async (req, res) => {
  const args = { text: String(req.body?.text || "").slice(0, 200000), caseNo: String(req.body?.caseNo || "") };
  if (!args.text.trim()) return res.status(400).json({ message: "請貼上 ATC 代碼或藥品清單文字。" });
  if (req.body?.preview) return res.json(await caseExport.previewUpload(args));
  const r = await caseExport.exportFromUpload(args);
  return sendZip(res, `${r.case}_藥品清單.zip`, r.buffer);
}));

router.post("/case-rows", wrapStatus(async (req, res) => {
  const r = await caseExport.exportFromRows({
    rows: req.body?.rows, caseNo: String(req.body?.caseNo || ""), source: String(req.body?.source || ""),
  });
  sendZip(res, `${r.case}_藥品清單.zip`, r.buffer);
}));

// ---------- 中藥（健保署中藥用藥品項表） ----------
router.get("/tcm/status", wrap(async (_req, res) => res.json(await tcm.status())));
router.get("/tcm/search", wrap(async (req, res) => res.json(await tcm.search(req.query))));
router.get("/tcm/item/:code", wrap(async (req, res) => {
  const it = await tcm.item(req.params.code);
  if (!it) return res.status(404).json({ message: "找不到這個中藥代碼" });
  return res.json(it);
}));
router.post("/tcm/refresh", requireAuth, wrapStatus(async (_req, res) => res.json(await tcm.refresh())));
router.post(
  "/tcm/upload",
  requireAuth,
  express.raw({ type: () => true, limit: "30mb" }),
  wrapStatus(async (req, res) => res.json(await tcm.saveUpload(String(req.query.kind || ""), req.body))),
);

router.post("/check", wrap(async (req, res) => {
  const codes = Array.isArray(req.body?.codes) ? req.body.codes.slice(0, 100) : [];
  res.json(await platform.checkOrder(codes));
}));

module.exports = router;
