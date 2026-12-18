import {
  getItemNodeMeta,
  getTreeNodeMeta,
  normalizeTreeNodeToResult,
  sortResultsForCodeSystem,
} from '../../../shared/utils/searchHelpers';
import {
  fetchLoincNodeSelf,
  fetchLoincTermDetail,
  fetchLoincTreeChildren,
} from '../api/loincSearchApi';

function normalizeChildNodes(children = []) {
  return sortResultsForCodeSystem(
    'LOINC',
    children.map((child) => normalizeTreeNodeToResult(child, 'LOINC'))
  );
}

function createMeta(meta = {}, loincHierarchy = 'component_by_system') {
  const { nodeLabel, nodeType, nodeLevel, nodeKey, nodeCode, hierarchy } = meta;

  return {
    nodeLabel,
    nodeType,
    nodeLevel,
    nodeKey,
    nodeCode,
    hierarchy: hierarchy || loincHierarchy || 'component_by_system',
  };
}

function isLoincBranchLike(item, meta = {}) {
  const code = String(item?.code || meta?.nodeCode || '').trim().toUpperCase();
  const nodeType = String(
    item?.extra?.node_type ||
      item?.extra?.nodeType ||
      item?.extra?.type ||
      meta?.nodeType ||
      item?.type ||
      ''
  ).toLowerCase();
  const hasChildren = Boolean(
    item?.extra?.has_children ||
      item?.extra?.child_count > 0 ||
      item?.hasChildren ||
      (Array.isArray(item?.children) && item.children.length > 0)
  );

  if (hasChildren) return true;
  if (code.startsWith('LP')) return true;
  if (['loinc_group', 'group', 'class', 'category', 'panel'].includes(nodeType)) return true;
  return false;
}

function mergeLoincDetail(fallbackItem, detailItem) {
  if (!detailItem) return fallbackItem || null;
  if (!fallbackItem) return detailItem;

  return {
    ...fallbackItem,
    ...detailItem,
    codeSystem: 'LOINC',
    code: detailItem.code || fallbackItem.code,
    en: detailItem.en || fallbackItem.en,
    zh: detailItem.zh || fallbackItem.zh,
    cn: detailItem.cn || fallbackItem.cn,
    extra: {
      ...(fallbackItem.extra || {}),
      ...(detailItem.extra || {}),
    },
    type: detailItem.type || fallbackItem.type || 'code',
  };
}

async function loadFullLoincTerm(item, meta) {
  const code = String(meta?.nodeCode || item?.code || '').trim().replace(/\s+/g, '');
  if (!code) return item || null;

  const detail = await fetchLoincTermDetail(code, meta);
  return mergeLoincDetail(item, detail);
}

export async function handleLoincResultDrillDown({
  item,
  setField,
  setResults,
  setSelectedItem,
  pushResultsHistory,
  loincHierarchy,
}) {
  const meta = createMeta(getItemNodeMeta(item), loincHierarchy);
  const isBranchLike = isLoincBranchLike(item, meta);
  const localChildren = Array.isArray(item?.children)
    ? normalizeChildNodes(item.children)
    : [];

  if (isBranchLike && localChildren.length > 0) {
    pushResultsHistory?.();
    setField('tree_children');
    setResults(localChildren);
    setSelectedItem(null);
    return { navigated: true };
  }

  if (isBranchLike) {
    const childList = sortResultsForCodeSystem(
      'LOINC',
      await fetchLoincTreeChildren(meta)
    );

    if (childList.length > 0) {
      pushResultsHistory?.();
      setField('tree_children');
      setResults(childList);
      setSelectedItem(null);
      return { navigated: true };
    }
  }

  setField(meta.nodeCode ? 'code' : 'node_self');

  const detailItem = await loadFullLoincTerm(item, meta);
  if (detailItem) {
    setSelectedItem(detailItem);
  } else {
    const list = await fetchLoincNodeSelf(meta);
    setSelectedItem(list.length > 0 ? mergeLoincDetail(item, list[0]) : item || null);
  }

  return { navigated: false };
}

export async function handleLoincTreeSelect({
  node,
  activeTab,
  handleSearch,
  setField,
  setKeyword,
  setResults,
  setSelectedItem,
  loincHierarchy,
}) {
  const meta = createMeta(getTreeNodeMeta(node), loincHierarchy);
  const keywordToUse = meta.nodeCode || meta.nodeLabel || '';
  const fallbackItem = normalizeTreeNodeToResult(node, 'LOINC');
  setKeyword(keywordToUse);

  const localChildren = Array.isArray(node?.children)
    ? normalizeChildNodes(node.children)
    : [];

  if (localChildren.length > 0) {
    setField('tree_children');
    setResults(localChildren);
    setSelectedItem(null);
    return;
  }

  // LOINC leaf term: do not ask for children first.  Load full term detail directly.
  // Otherwise the API may return the term itself as a "child", causing the Detail panel to only
  // receive the short tree-node summary.
  const normalizedCode = String(meta.nodeCode || '').trim().toUpperCase();
  const nodeHasChildren = Boolean(node?.hasChildren || (Array.isArray(node?.children) && node.children.length > 0));
  if (normalizedCode && !normalizedCode.startsWith('LP') && !nodeHasChildren) {
    setField('code');
    const detailItem = await loadFullLoincTerm(fallbackItem, meta);
    setResults([detailItem || fallbackItem]);
    setSelectedItem(detailItem || fallbackItem);
    return;
  }

  const childList = sortResultsForCodeSystem(
    'LOINC',
    await fetchLoincTreeChildren(meta)
  );

  if (childList.length > 0) {
    setField('tree_children');
    setResults(childList);
    setSelectedItem(null);
    return;
  }

  setField(meta.nodeCode ? 'code' : 'node_self');

  const detailItem = await loadFullLoincTerm(fallbackItem, meta);
  if (detailItem?.extra?.is_full_loinc_term) {
    setResults([detailItem]);
    setSelectedItem(detailItem);
    return;
  }

  const list = await fetchLoincNodeSelf(meta);

  if (list.length > 0) {
    const merged = mergeLoincDetail(fallbackItem, list[0]);
    setResults([merged]);
    setSelectedItem(merged);
  } else {
    setResults([fallbackItem]);
    setSelectedItem(fallbackItem);
  }
}
