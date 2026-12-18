const { getDb } = require("../../config/db");
const { clean, uniqueJoin } = require("../../lib/text");

const WHO_COLLECTION = "Medication_DB.who_atc";

let cache = null;

function addPart(bucket, value) {
  const text = clean(value);
  if (text && !bucket.includes(text)) bucket.push(text);
}

async function loadWhoIndex() {
  if (cache) return cache;

  const docs = await getDb().collection(WHO_COLLECTION).find({}).toArray();
  const byCode = new Map();

  for (const doc of docs) {
    const code = clean(doc["ATC代碼"]);
    if (!code) continue;

    if (!byCode.has(code)) {
      byCode.set(code, {
        code,
        name: clean(doc["藥品/類別名稱"]),
        level: Number(doc["層級"] || 0),
        parent: clean(doc["上層代碼"]),
        ddds: [],
        units: [],
        routes: [],
        notes: [],
      });
    }

    const node = byCode.get(code);
    if (!node.name) node.name = clean(doc["藥品/類別名稱"]);
    addPart(node.ddds, doc.DDD);
    addPart(node.units, doc["單位"]);
    addPart(node.routes, doc["給藥途徑"]);
    addPart(node.notes, doc["備註"]);
  }

  const children = new Map();
  for (const node of byCode.values()) {
    const key = node.parent || "";
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(node);
  }
  for (const list of children.values()) {
    list.sort((a, b) => a.code.localeCompare(b.code));
  }

  cache = { byCode, children };
  return cache;
}

function splitParts(list) {
  const out = [];
  for (const value of list || []) {
    for (const part of String(value).split("|")) {
      const text = part.trim();
      if (text) out.push(text);
    }
  }
  return out;
}

function whoExtra(node) {
  if (!node) {
    return { ddd: "", who_unit: "", who_route: "", who_note: "" };
  }

  const ddds = splitParts(node.ddds);
  const units = splitParts(node.units);
  const routes = splitParts(node.routes);
  const aligned = ddds.length > 0 && ddds.length === units.length && ddds.length === routes.length;

  return {
    ddd: aligned
      ? ddds.map((value, index) => `${value} ${units[index]} (${routes[index]})`).join(" | ")
      : uniqueJoin(ddds),
    who_unit: aligned ? "" : uniqueJoin(units),
    who_route: uniqueJoin(routes),
    who_note: uniqueJoin(splitParts(node.notes)),
  };
}

function toTreeNode(node, childrenOf) {
  const kids = childrenOf.get(node.code) || [];
  const hasChildren = kids.length > 0;
  return {
    nodeKey: node.code,
    code: node.code,
    label: node.name,
    zh: node.name,
    cn: "",
    en: node.name,
    type: hasChildren ? "atc_group" : "atc_term",
    nodeType: hasChildren ? "atc_group" : "atc_term",
    level: node.level,
    sort_order: 0,
    parent: node.parent,
    parentKey: node.parent,
    hasChildren,
    childCount: kids.length,
    children: kids.map((child) => toTreeNode(child, childrenOf)),
    ...whoExtra(node),
  };
}

function toSearchSource(node, childrenOf) {
  const kids = childrenOf.get(node.code) || [];
  const hasChildren = kids.length > 0;
  return {
    nodeKey: node.code,
    code: node.code,
    zh: node.name,
    en: node.name,
    label: node.name,
    level: node.level,
    parent: node.parent,
    parentKey: node.parent,
    nodeType: hasChildren ? "atc_group" : "atc_term",
    type: hasChildren ? "atc_group" : "atc_term",
    hasChildren,
    children: kids.map((child) => toSearchSource(child, childrenOf)),
    ...whoExtra(node),
  };
}

async function getWhoTree() {
  const index = await loadWhoIndex();
  const roots = index.children.get("") || [];
  return roots.map((node) => toTreeNode(node, index.children));
}

async function findWhoByName(keywordRegex, limit = 40, keyword = "") {
  const index = await loadWhoIndex();
  const key = String(keyword || "").trim().toLowerCase();
  const matches = [];
  for (const node of index.byCode.values()) {
    if (keywordRegex.test(node.name) || keywordRegex.test(node.code)) {
      matches.push(node);
    }
  }

  function rank(node) {
    const name = node.name.toLowerCase();
    if (key && name === key) return 0;
    if (key && name.startsWith(key)) return 1;
    if (keywordRegex.test(node.name)) return 2;
    return 3;
  }

  matches.sort((a, b) => rank(a) - rank(b) || a.code.localeCompare(b.code));
  return matches.slice(0, limit);
}

async function whoByCodes(codes) {
  const index = await loadWhoIndex();
  const map = new Map();
  for (const code of codes) {
    const node = index.byCode.get(code);
    if (node) map.set(code, node);
  }
  return map;
}

module.exports = {
  loadWhoIndex,
  whoExtra,
  getWhoTree,
  toSearchSource,
  findWhoByName,
  whoByCodes,
};
