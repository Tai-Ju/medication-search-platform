const { getDb } = require("../../config/db");
const { clean, containsRegex } = require("../../lib/text");

const RESULT_LIMIT = 80;

const ICD = {
  ICD9: { collection: "ICD_DB.ICD9", parentField: "parent", keyField: "code" },
  ICD10: { collection: "ICD_DB.ICD10", parentField: "parent", keyField: "code" },
  ICD11: { collection: "ICD_DB.ICD11", parentField: "parent_node_id", keyField: "node_id" },
};

function isIcdType(type) {
  return Boolean(ICD[type]);
}

function icdResult(doc, hasChildren) {
  const nodeKey = doc.node_id || doc.code || "";
  return {
    _id: String(doc._id),
    codeSystem: doc.system || "",
    code: doc.code || "",
    zh: doc.zh || "",
    cn: doc.cn || "",
    en: doc.en || "",
    extra: {
      type: doc.type || "code",
      node_type: doc.type || "code",
      nodeType: doc.type || "code",
      level: doc.level || 0,
      parent: doc.parent || "",
      node_key: nodeKey,
      has_children: Boolean(hasChildren),
      child_count: hasChildren ? 1 : 0,
    },
  };
}

async function markIcdChildren(col, spec, docs) {
  const keys = docs.map((doc) => doc[spec.keyField]).filter(Boolean);
  if (!keys.length) return docs.map((doc) => icdResult(doc, false));
  const parents = await col.distinct(spec.parentField, { [spec.parentField]: { $in: keys } });
  const childSet = new Set(parents.map((value) => String(value)));
  return docs.map((doc) => icdResult(doc, childSet.has(String(doc[spec.keyField]))));
}

async function searchIcd(type, body) {
  const spec = ICD[type];
  const col = getDb().collection(spec.collection);
  const field = String(body.field || "all");
  const keyword = clean(body.keyword);
  const nodeCode = clean(body.nodeCode);
  const nodeKey = clean(body.nodeKey);

  if (field === "tree_children") {
    const parent = nodeKey || nodeCode;
    const docs = await col
      .find({ [spec.parentField]: parent })
      .sort({ sort_order: 1, code: 1 })
      .limit(2000)
      .toArray();
    return markIcdChildren(col, spec, docs);
  }

  if (field === "node_self") {
    const filter = nodeKey && spec.keyField === "node_id"
      ? { node_id: nodeKey }
      : { code: nodeCode || keyword };
    const docs = await col.find(filter).limit(20).toArray();
    return markIcdChildren(col, spec, docs);
  }

  if (!keyword) return [];
  const rx = containsRegex(keyword);
  let filter;
  if (field === "code") filter = { code: rx };
  else if (field === "en") filter = { en: rx };
  else if (field === "zh") filter = { zh: rx };
  else if (field === "cn") filter = { cn: rx };
  else filter = { $or: [{ code: rx }, { en: rx }, { zh: rx }, { cn: rx }] };

  const docs = await col.find(filter).sort({ level: 1, sort_order: 1, code: 1 }).limit(RESULT_LIMIT).toArray();
  return markIcdChildren(col, spec, docs);
}

function icdTreeNode(doc, hasChildren) {
  return {
    nodeKey: doc.node_id || doc.code,
    code: doc.code || "",
    label: doc.zh || doc.en || doc.code || "",
    zh: doc.zh || "",
    cn: doc.cn || "",
    en: doc.en || "",
    type: doc.type || "code",
    nodeType: doc.type || "code",
    level: doc.level || 0,
    sort_order: doc.sort_order || 0,
    use: doc.use || 0,
    parent: doc.parent || "",
    parentKey: doc.parent_node_id || doc.parent || "",
    hasChildren,
    children: [],
  };
}

async function loadIcdTree(type, parentNodeKey) {
  const spec = ICD[type];
  const col = getDb().collection(spec.collection);
  const parent = clean(parentNodeKey);
  const filter = parent
    ? { [spec.parentField]: parent }
    : { [spec.parentField]: "", type: "chapter" };
  const docs = await col
    .find(filter)
    .sort({ sort_order: 1, code: 1 })
    .limit(2000)
    .toArray();

  const keys = docs.map((doc) => doc[spec.keyField]).filter(Boolean);
  const childParents = keys.length
    ? await col.distinct(spec.parentField, { [spec.parentField]: { $in: keys } })
    : [];
  const childSet = new Set(childParents.map((value) => String(value)));

  return docs.map((doc) => icdTreeNode(doc, childSet.has(String(doc[spec.keyField]))));
}

module.exports = {
  isIcdType,
  searchIcd,
  loadIcdTree,
};
