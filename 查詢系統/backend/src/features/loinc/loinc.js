const { getDb } = require("../../config/db");
const { clean, containsRegex } = require("../../lib/text");

const RESULT_LIMIT = 80;

function loincResult(doc) {
  const display = doc.display_name || {};
  const component = doc.component || {};
  const path = Array.isArray(doc.tree_paths) ? doc.tree_paths[0] : null;
  return {
    _id: String(doc._id || doc.loinc_num),
    codeSystem: "LOINC",
    code: doc.loinc_num || "",
    zh: display.zh_tw || component.zh_tw || display.en || "",
    cn: display.zh_cn || component.zh_cn || "",
    en: display.en || doc.long_common_name || component.en || "",
    extra: {
      is_full_loinc_term: true,
      path_text: path?.path_text || "",
      tree_paths: doc.tree_paths || [],
      COMPONENT_EN: component.en || "",
      COMPONENT_ZH_TW: component.zh_tw || "",
      COMPONENT_ZH_CN: component.zh_cn || "",
      SYSTEM: doc.system || "",
      SYSTEM_ZH_TW: doc.system_i18n?.zh_tw || "",
      SYSTEM_ZH_CN: doc.system_i18n?.zh_cn || "",
      SCALE_TYP: doc.scale_typ || "",
      PROPERTY: doc.property || "",
      PROPERTY_ZH_TW: doc.property_i18n?.zh_tw || "",
      PROPERTY_ZH_CN: doc.property_i18n?.zh_cn || "",
      TIME_ASPCT: doc.time_aspct || "",
      METHOD_TYP: doc.method_typ || "",
      METHOD_ZH_TW: doc.method_i18n?.zh_tw || "",
      METHOD_ZH_CN: doc.method_i18n?.zh_cn || "",
      STATUS: doc.status || "",
      VERSION_LAST_CHANGED: doc.version_last_changed || "",
      CLASS: doc.class || "",
      CLASSTYPE: doc.classtype || "",
      CLASS_ZH_TW: doc.class_i18n?.zh_tw || "",
      CLASS_ZH_CN: doc.class_i18n?.zh_cn || "",
      LONG_COMMON_NAME: doc.long_common_name || "",
      SHORTNAME: doc.shortname || "",
      CONSUMER_NAME: doc.consumer_name || "",
      DEFINITION_DESCRIPTION: doc.definition_description || "",
      EXAMPLE_UNITS: doc.example_units || "",
      EXAMPLE_UCUM_UNITS: doc.example_ucum_units || "",
      ORDER_OBS: doc.order_obs || "",
      PANEL_TYPE: doc.panel_type || "",
      node_type: "code",
      nodeType: "code",
      has_children: false,
    },
  };
}

function loincNodeResult(doc) {
  const isTerm = Boolean(doc.loinc_num);
  return {
    _id: `loinc_node_${doc.node_key}`,
    codeSystem: "LOINC",
    code: doc.loinc_num || doc.code || "",
    zh: doc.text || "",
    cn: "",
    en: doc.text || "",
    extra: {
      is_full_loinc_term: false,
      node_key: doc.node_key,
      node_type: doc.node_type || (isTerm ? "code" : "group"),
      nodeType: doc.node_type || (isTerm ? "code" : "group"),
      type: doc.node_type || (isTerm ? "code" : "group"),
      level: doc.level || 0,
      parent: doc.parent_key || "",
      hierarchy: doc.tree_type || "",
      has_children: Boolean(doc.has_children),
      child_count: doc.child_count || 0,
      path_text: Array.isArray(doc.path_texts) ? doc.path_texts.join(" > ") : "",
    },
  };
}

async function searchLoinc(body) {
  const field = String(body.field || "all");
  const keyword = clean(body.keyword);
  const hierarchy = clean(body.hierarchy) || "component_by_system";
  const nodeKey = clean(body.nodeKey);
  const nodeCode = clean(body.nodeCode);

  if (field === "tree_children") {
    const docs = await getDb()
      .collection("Loinc_DB.loinc_tree_nodes")
      .find({
        tree_type: hierarchy,
        parent_key: nodeKey || nodeCode,
      })
      .sort({ sort_order: 1, sequence: 1 })
      .limit(800)
      .toArray();
    return docs.map(loincNodeResult);
  }

  if (field === "node_self") {
    if (nodeCode && !nodeCode.startsWith("LP") && !nodeCode.startsWith("ROOT:")) {
      const term = await getDb().collection("Loinc_DB.loinc_terms").findOne({ loinc_num: nodeCode });
      if (term) return [loincResult(term)];
    }
    const node = nodeKey
      ? await getDb().collection("Loinc_DB.loinc_tree_nodes").findOne({ node_key: nodeKey, tree_type: hierarchy })
      : null;
    return node ? [loincNodeResult(node)] : [];
  }

  if (!keyword) return [];
  const rx = containsRegex(keyword);

  if (field === "code" || /^\d{3,}-\d$/.test(keyword.replace(/\s+/g, ""))) {
    const exact = await getDb().collection("Loinc_DB.loinc_terms").findOne({
      loinc_num: keyword.replace(/\s+/g, ""),
    });
    if (exact) return [loincResult(exact)];
  }

  const docs = await getDb()
    .collection("Loinc_DB.loinc_terms")
    .find({ search_text: rx })
    .limit(RESULT_LIMIT)
    .toArray();
  return docs.map(loincResult);
}

function loincTreeNode(doc) {
  return {
    nodeKey: doc.node_key,
    code: doc.code || doc.loinc_num || "",
    label: doc.text || doc.code || "",
    zh: doc.text || "",
    cn: "",
    en: doc.text || "",
    type: doc.node_type || "group",
    nodeType: doc.node_type || "group",
    level: doc.level || 0,
    sort_order: doc.sort_order || doc.sequence || 0,
    parentKey: doc.parent_key || "",
    hasChildren: Boolean(doc.has_children),
    childCount: doc.child_count || 0,
    termCount: doc.term_count || 0,
    hierarchy: doc.tree_type || "",
    children: [],
  };
}

async function loadLoincTree(hierarchy, parentNodeKey) {
  const parent = clean(parentNodeKey);
  const docs = await getDb()
    .collection("Loinc_DB.loinc_tree_nodes")
    .find({
      tree_type: hierarchy,
      parent_key: parent ? parent : { $in: [null, ""] },
    })
    .sort({ sort_order: 1, sequence: 1, code: 1 })
    .limit(800)
    .toArray();
  return docs.map(loincTreeNode);
}

module.exports = {
  searchLoinc,
  loadLoincTree,
};
