export function getNodeLabel(node) {
  return (
    node?.label ||
    node?.zh ||
    node?.name_zh ||
    node?.title ||
    node?.name ||
    node?.text ||
    node?.en ||
    node?.name_en ||
    ""
  );
}

export function normalizeTreeNodeToResult(node, codeSystem) {
  const label = getNodeLabel(node);

  return {
    _id: `tree_${node?.nodeKey || node?.code || "unknown"}`,
    codeSystem,
    code: node?.code || "",
    en: node?.en || "",
    zh: node?.zh || label || "",
    cn: node?.cn || "",
    extra: {
      node_key: node?.nodeKey || "",
      node_type: node?.nodeType || node?.type || "",
      type: node?.type || node?.nodeType || "",
      level: node?.level || "",
      parent_key: node?.parentKey || "",
      parent: node?.parent || "",
      nodeType: node?.nodeType || node?.type || "",
      hierarchy: node?.hierarchy || node?.extra?.hierarchy || "",
      synthetic: Boolean(node?.synthetic || node?.extra?.synthetic),
    },
  };
}

export function getItemNodeMeta(item) {
  return {
    nodeType:
      item?.extra?.nodeType ||
      item?.extra?.node_type ||
      item?.extra?.type ||
      item?.nodeType ||
      item?.type ||
      "code",
    nodeLevel: Number(item?.extra?.level || item?.level || 0),
    nodeKey: item?.extra?.node_key || item?.nodeKey || "",
    nodeCode: item?.code || "",
    nodeLabel:
      item?.zh ||
      item?.cn ||
      item?.label ||
      item?.title ||
      item?.name ||
      item?.en ||
      "",
    hierarchy: item?.extra?.hierarchy || item?.hierarchy || '',
    synthetic: Boolean(item?.extra?.synthetic || item?.synthetic),
  };
}

export function getTreeNodeMeta(node) {
  const nodeLabel = getNodeLabel(node);

  return {
    hasChildren: Boolean((Array.isArray(node?.children) && node.children.length > 0) || node?.hasChildren),
    nodeLabel,
    nodeType: node?.nodeType || node?.type || "",
    nodeLevel: Number(node?.level ?? 0),
    nodeKey: node?.nodeKey || "",
    nodeCode: node?.code || "",
    nextKeyword: node?.code || nodeLabel || "",
    hierarchy: node?.hierarchy || '',
    synthetic: Boolean(node?.synthetic),
  };
}

function naturalCompare(a = "", b = "") {
  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function getTypePriority(codeSystem, item) {
  const rawType = String(
    item?.extra?.node_type ??
      item?.extra?.nodeType ??
      item?.extra?.type ??
      item?.nodeType ??
      item?.type ??
      ""
  ).toLowerCase();

  if (codeSystem === "ICD11") {
    if (rawType === "chapter") return 1;
    if (rawType === "block") return 2;
    if (rawType === "category") return 3;
    if (rawType === "node") return 4;
    if (rawType === "code") return 9;
    return 5;
  }

  if (codeSystem === "ICD10" || codeSystem === "ICD9") {
    if (rawType === "chapter") return 1;
    if (rawType === "section") return 2;
    if (rawType === "block") return 3;
    if (rawType === "category") return 4;
    if (rawType === "code") return 9;
    return 5;
  }

  if (codeSystem === "LOINC") {
    if (rawType === 'loinc_group' || rawType === 'group' || rawType === 'class') return 1;
    if (rawType === 'category') return 3;
    if (rawType === 'panel') return 4;
    if (rawType === 'code') return 9;
    return 5;
  }

  return 5;
}

export function sortResultsForCodeSystem(codeSystem, list = []) {
  return [...list].sort((a, b) => {
    const aTypePriority = getTypePriority(codeSystem, a);
    const bTypePriority = getTypePriority(codeSystem, b);

    if (aTypePriority !== bTypePriority) {
      return aTypePriority - bTypePriority;
    }

    const aSort = Number.isFinite(Number(a?.sort_order))
      ? Number(a.sort_order)
      : Number.isFinite(Number(a?.extra?.sort_order))
        ? Number(a.extra.sort_order)
        : Number.MAX_SAFE_INTEGER;

    const bSort = Number.isFinite(Number(b?.sort_order))
      ? Number(b.sort_order)
      : Number.isFinite(Number(b?.extra?.sort_order))
        ? Number(b.extra.sort_order)
        : Number.MAX_SAFE_INTEGER;

    if (aSort !== bSort) {
      return aSort - bSort;
    }

    const aLevel = Number.isFinite(Number(a?.extra?.level ?? a?.level))
      ? Number(a?.extra?.level ?? a?.level)
      : Number.MAX_SAFE_INTEGER;

    const bLevel = Number.isFinite(Number(b?.extra?.level ?? b?.level))
      ? Number(b?.extra?.level ?? b?.level)
      : Number.MAX_SAFE_INTEGER;

    if (aLevel !== bLevel) {
      return aLevel - bLevel;
    }

    return naturalCompare(a?.code, b?.code);
  });
}