import {
  getItemNodeMeta,
  getTreeNodeMeta,
  normalizeTreeNodeToResult,
  sortResultsForCodeSystem,
} from '../../../shared/utils/searchHelpers';
import {
  fetchIcdNodeSelf,
  fetchIcdTreeChildren,
} from '../api/icdSearchApi';

function toSortedList(type, list) {
  return sortResultsForCodeSystem(type, Array.isArray(list) ? list : []);
}

function createMeta(meta = {}) {
  const { nodeType, nodeLevel, nodeKey, nodeCode, nodeLabel } = meta;

  return {
    nodeType,
    nodeLevel,
    nodeKey,
    nodeCode,
    nodeLabel,
  };
}

export async function handleIcdResultDrillDown({
  item,
  activeTab,
  setField,
  setResults,
  setSelectedItem,
  pushResultsHistory,
}) {
  const meta = createMeta(getItemNodeMeta(item));
  const childList = toSortedList(
    activeTab,
    await fetchIcdTreeChildren(activeTab, meta)
  );

  if (childList.length > 0) {
    pushResultsHistory?.();
    setField('tree_children');
    setResults(childList);
    setSelectedItem(null);
    return { navigated: true };
  }

  setField('node_self');

  const detailList = await fetchIcdNodeSelf(activeTab, meta);

  if (detailList.length > 0) {
    setSelectedItem(detailList[0]);
  } else {
    setSelectedItem(item);
  }

  return { navigated: false };
}

export async function handleIcdTreeSelect({
  node,
  activeTab,
  handleSearch,
  setKeyword,
  setField,
  setResults,
  setSelectedItem,
}) {
  const meta = createMeta(getTreeNodeMeta(node));
  const keywordToUse = meta.nodeCode || meta.nodeLabel || '';
  const fallbackItem = normalizeTreeNodeToResult(node, activeTab);

  setKeyword(keywordToUse);

  const childList = toSortedList(
    activeTab,
    await fetchIcdTreeChildren(activeTab, meta)
  );

  if (childList.length > 0) {
    if (activeTab === 'ICD9') {
      setField('tree_children');
      setResults(childList);
      setSelectedItem(null);
      return;
    }

    const nextField = 'tree_children';
    setField(nextField);

    await handleSearch(keywordToUse, nextField, activeTab, meta);
    return;
  }

  setField('node_self');

  const detailList = await fetchIcdNodeSelf(activeTab, meta);

  if (detailList.length > 0) {
    setResults(detailList);
    setSelectedItem(detailList[0]);
  } else {
    setResults([fallbackItem]);
    setSelectedItem(fallbackItem);
  }
}
