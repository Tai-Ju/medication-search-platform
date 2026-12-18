/**
 * R05 進階查詢（PubMed 寫法）：
 *   metformin[ing] AND A10*[ATC]
 *   (C09A[ATC] OR C09C[ATC]) NOT C09AA01[ATC]
 *   "valproic acid"[name]
 * 欄位：[ATC] [name]／[品名] [ing]／[成分] [nhi]／[健保] [lic]／[許可證] [vendor]／[藥商] [all]／[全部]；
 * 沒寫欄位用目前選的欄位。AND／OR／NOT 不分大小寫，也可寫 且／或／非；相鄰的詞視為 AND；括號優先。
 * 搜尋框只放幾個 ATC 代碼（例：C09A C09C N03AX09）時視為 OR。
 * 逗號、頓號、分號分開的詞也視為 OR；最後一個詞有欄位標籤時，同一串都用那個欄位（例：C09A,J01[ATC]）。
 */
const FIELD_ALIAS = {
  atc: "atc", name: "name", "品名": "name", "名稱": "name", ing: "ing", "成分": "ing",
  nhi: "nhi", "健保": "nhi", "健保代碼": "nhi", lic: "lic", "許可證": "lic", vendor: "vendor", "藥商": "vendor",
  all: "all", "全部": "all",
};
const OPS = { and: "AND", "且": "AND", or: "OR", "或": "OR", not: "NOT", "非": "NOT" };
const ATC_TOKEN = /^[A-Z]\d{2}[A-Z0-9]{0,4}\*?$/i;

function tokenize(text) {
  const out = [];
  const re = /\s*(?:(\()|(\))|([,，、;；])|"([^"]*)"((?:\[[^\]]*\])?)|([^\s()",，、;；]+?)((?:\[[^\]]*\])?)(?=[\s()",，、;；]|$))/gy;
  let m;
  while ((m = re.exec(text)) && m[0]) {
    if (m[1]) out.push({ t: "(" });
    else if (m[2]) out.push({ t: ")" });
    else if (m[3]) { if (out.length && out[out.length - 1].t !== "op") out.push({ t: "op", op: "OR", sep: true }); }
    else {
      m = [m[0], m[1], m[2], m[4], m[5], m[6], m[7]];
      const value = m[3] !== undefined ? m[3] : m[5];
      const tag = (m[4] || m[6] || "").replace(/^\[|\]$/g, "").trim().toLowerCase();
      if (!tag && m[3] === undefined && OPS[value.toLowerCase()]) out.push({ t: "op", op: OPS[value.toLowerCase()] });
      else out.push({ t: "term", value, tag, quoted: m[3] !== undefined });
    }
  }
  // 「C09A,J01[ATC]」：逗號串成的一串，最後一個詞的欄位套用到同一串沒寫欄位的詞
  for (let i = 0; i < out.length; i += 1) {
    if (out[i].t !== "term") continue;
    let j = i;
    while (out[j + 1]?.sep && out[j + 2]?.t === "term") j += 2;
    const tag = out[j].tag;
    if (j > i && tag) for (let k = i; k <= j; k += 2) if (!out[k].tag) out[k].tag = tag;
    i = j;
  }
  while (out.length && out[out.length - 1].sep) out.pop();
  return out;
}

/** 有沒有用到進階寫法（運算子、欄位標籤、括號、引號） */
function isAdvanced(text) {
  return /\[[^\]]+\]|[()"]|\s(AND|OR|NOT)\s|\s(且|或|非)\s|^NOT\s/i.test(` ${text} `) || /[,，、;；]/.test(text);
}

function atcList(text) {
  const parts = String(text || "").split(/[\s,，、;；]+/).filter(Boolean);
  return parts.length > 1 && parts.every((p) => ATC_TOKEN.test(p)) ? parts.map((p) => p.toUpperCase()) : null;
}

function parse(text, defaultField = "all") {
  const toks = tokenize(text);
  let i = 0;
  const err = (msg) => { const e = new Error(`查詢式看不懂：${msg}`); e.statusCode = 400; throw e; };
  function primary() {
    const tk = toks[i];
    if (!tk) err("結尾少了詞");
    if (tk.t === "(") {
      i += 1;
      const node = orExpr();
      if (toks[i]?.t !== ")") err("括號沒有成對");
      i += 1;
      return node;
    }
    if (tk.t === "term") {
      const one = (x) => {
        const field = x.tag ? FIELD_ALIAS[x.tag] : defaultField;
        if (!field) err(`沒有 [${x.tag}] 這個欄位`);
        return { t: "term", field, value: x.value };
      };
      i += 1;
      let node = one(tk);
      // 逗號串起來的詞先合成 OR（比 AND 優先）
      while (toks[i]?.sep && toks[i + 1]?.t === "term") { node = { t: "or", a: node, b: one(toks[i + 1]) }; i += 2; }
      return node;
    }
    if (tk.t === "op" && tk.op === "NOT" && i === 0) { i += 1; return { t: "not", a: null, b: primary() }; }
    return err(`「${tk.op || tk.t}」的位置不對`);
  }
  function andExpr() {
    let node = primary();
    for (;;) {
      const tk = toks[i];
      if (tk?.t === "op" && (tk.op === "AND" || tk.op === "NOT")) { i += 1; node = { t: tk.op === "AND" ? "and" : "not", a: node, b: primary() }; }
      else if (tk && (tk.t === "term" || tk.t === "(")) node = { t: "and", a: node, b: primary() };
      else return node;
    }
  }
  function orExpr() {
    let node = andExpr();
    while (toks[i]?.t === "op" && toks[i].op === "OR") { i += 1; node = { t: "or", a: node, b: andExpr() }; }
    return node;
  }
  if (!toks.length) return null;
  const tree = orExpr();
  if (i < toks.length) err("多了右括號或運算子");
  return tree;
}

function termMatch(row, node) {
  if (node.field === "atc") {
    const code = node.value.toUpperCase().replace(/\*+$/, "");
    return (row.atcs || [row.atc]).some((a) => a && a.startsWith(code));
  }
  const hay = row.h[node.field] || row.h.all;
  return hay.includes(node.value.toLowerCase());
}

function evaluate(node, row) {
  if (!node) return true;
  switch (node.t) {
    case "term": return termMatch(row, node);
    case "and": return evaluate(node.a, row) && evaluate(node.b, row);
    case "or": return evaluate(node.a, row) || evaluate(node.b, row);
    case "not": return (node.a ? evaluate(node.a, row) : true) && !evaluate(node.b, row);
    default: return true;
  }
}

/** 把查詢式還原成文字（顯示用） */
function show(node) {
  if (!node) return "";
  if (node.t === "term") return `${/\s/.test(node.value) ? `"${node.value}"` : node.value}[${node.field.toUpperCase()}]`;
  const wrap = (n) => (n && n.t !== "term" ? `(${show(n)})` : show(n));
  if (node.t === "not" && !node.a) return `NOT ${wrap(node.b)}`;
  return `${wrap(node.a)} ${node.t.toUpperCase()} ${wrap(node.b)}`;
}

/** 學術部匯出用：只含 ATC 詞的查詢式 → 納入與排除的 ATC；有其他欄位時回傳 null */
function atcOnly(node) {
  const include = [];
  const exclude = [];
  let ok = true;
  (function walk(n, neg) {
    if (!n || !ok) return;
    if (n.t === "term") {
      if (n.field !== "atc" || !ATC_TOKEN.test(n.value)) { ok = false; return; }
      (neg ? exclude : include).push(n.value.toUpperCase().replace(/\*+$/, ""));
    } else if (n.t === "or") { walk(n.a, neg); walk(n.b, neg); }
    else if (n.t === "not") { if (n.a) walk(n.a, neg); walk(n.b, !neg); }
    else ok = false; // AND 兩個 ATC 在學術部格式沒有對應寫法
  }(node, false));
  return ok && include.length ? { include: [...new Set(include)], exclude: [...new Set(exclude)] } : null;
}

function positiveTerms(node, out = []) {
  if (!node) return out;
  if (node.t === "term") out.push(node.value.toLowerCase());
  else { positiveTerms(node.a, out); if (node.t !== "not") positiveTerms(node.b, out); }
  return out;
}

module.exports = { parse, evaluate, isAdvanced, atcList, atcOnly, show, positiveTerms, ATC_TOKEN };
