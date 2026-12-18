import { useCallback, useRef, useState } from 'react';
import { searchMedicationCodes } from '../api/medicationSearchApi';
import { sortResultsForCodeSystem } from '../../../shared/utils/searchHelpers';

const SEARCHABLE_FIELDS = [
  'all',
  'code',
  'ingredient',
  'nhi_code',
  'atc_code',
  'medication_name',
  'vendor_manufacturer',
];
const NAVIGATION_FIELDS = ['tree_children', 'node_self'];

function normalizeRequestField(field) {
  return SEARCHABLE_FIELDS.includes(field) || NAVIGATION_FIELDS.includes(field) ? field : 'all';
}

function getNodeLabel(node) {
  return (
    node?.zh ||
    node?.label ||
    node?.name_zh ||
    node?.title ||
    node?.name ||
    node?.text ||
    node?.cn ||
    node?.en ||
    node?.name_en ||
    node?.code ||
    ''
  );
}

function mapMedicationTreeNodeToResult(node) {
  const nodeCode = String(node?.code || '').trim();
  const children = Array.isArray(node?.children) ? node.children : [];
  const hasChildren = children.length > 0 || Boolean(node?.hasChildren);
  const nodeType = hasChildren ? 'atc_group' : 'atc_term';

  return {
    _id: `med_tree_${node?.nodeKey || nodeCode || Math.random().toString(36).slice(2)}`,
    codeSystem: 'MEDICATION',
    code: nodeCode,
    zh: getNodeLabel(node),
    cn: node?.cn || '',
    en: node?.en || node?.name_en || '',
    type: nodeType,
    extra: {
      node_key: node?.nodeKey || '',
      node_type: nodeType,
      nodeType,
      type: nodeType,
      level: node?.level || '',
      parent_key: node?.parentKey || '',
      parent: node?.parent || node?.parent_code || '',
      has_children: hasChildren,
      child_count: children.length,
      sourceNode: node,
    },
  };
}

function mapMedicationTreeChildrenToResults(node) {
  const children = Array.isArray(node?.children) ? node.children : [];
  return sortResultsForCodeSystem(
    'MEDICATION',
    children.map((child) => mapMedicationTreeNodeToResult(child))
  );
}

function isMedicationTreeGroup(item) {
  const nodeType = String(item?.extra?.node_type || item?.extra?.nodeType || item?.type || '').toLowerCase();
  const sourceNode = item?.extra?.sourceNode;
  return (
    nodeType === 'atc_group' ||
    Boolean(item?.extra?.has_children) ||
    Boolean(Array.isArray(sourceNode?.children) && sourceNode.children.length > 0)
  );
}

function isMedicationTreeTerm(item) {
  const nodeType = String(item?.extra?.node_type || item?.extra?.nodeType || item?.type || '').toLowerCase();
  return nodeType === 'atc_term' || String(item?._id || '').startsWith('med_tree_');
}

export function useMedicationSearch({ activeTab, keyword, field, setKeyword, setField }) {
  const [results, setResults] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [resultHistory, setResultHistory] = useState([]);
  const abortRef = useRef(null);

  const handleSearch = useCallback(
    async (
      customKeyword = keyword,
      customField = field,
      customType = activeTab,
      extraPayload = {}
    ) => {
      const normalizedKeyword = String(customKeyword || '').trim();
      const effectiveField = normalizeRequestField(customField);

      const isNavigationRequest = NAVIGATION_FIELDS.includes(effectiveField);

      if (!isNavigationRequest && !normalizedKeyword) {
        setResults([]);
        setSelectedItem(null);
        setResultHistory([]);
        setSearchError('請先輸入藥品名稱、成分、NHI / ATC 代碼或藥商');
        return;
      }

      try {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        setSearchLoading(true);
        setSearchError('');

        const data = await searchMedicationCodes(
          {
            keyword: normalizedKeyword,
            field: effectiveField,
            type: customType || 'MEDICATION',
            ...extraPayload,
          },
          controller.signal
        );

        const list = sortResultsForCodeSystem(
          'MEDICATION',
          Array.isArray(data?.results) ? data.results : []
        );

        setResults(list);
        setSelectedItem(list.length > 0 ? list[0] : null);
        if (!isNavigationRequest) setResultHistory([]);
      } catch (err) {
        if (err.name === 'AbortError') return;

        console.error('handleMedicationSearch error:', err);
        setResults([]);
        setSelectedItem(null);
        setSearchError(err.message || '藥物搜尋失敗');
      } finally {
        setSearchLoading(false);
      }
    },
    [keyword, field, activeTab]
  );

  const handleResultDrillDown = useCallback(async (item) => {
    if (isMedicationTreeGroup(item)) {
      const nextResults = mapMedicationTreeChildrenToResults(item.extra?.sourceNode || {});

      setResultHistory((prev) => [
        ...prev,
        {
          parentCode: item.extra?.parent || '',
          node: item.extra?.sourceNode || null,
          results,
          selectedItem,
        },
      ]);

      setResults(nextResults);
      setSelectedItem(null);
      return { navigated: true };
    }

    if (isMedicationTreeTerm(item)) {
      const nodeCode = String(item?.code || item?.extra?.sourceNode?.code || '').trim();
      if (nodeCode) {
        setResultHistory((prev) => [
          ...prev,
          {
            parentCode: item.extra?.parent || item.extra?.sourceNode?.parent || '',
            node: item.extra?.sourceNode || null,
            results,
            selectedItem,
          },
        ]);

        await handleSearch('', 'node_self', 'MEDICATION', {
          nodeCode,
          nodeType: item.extra?.sourceNode?.nodeType || item.extra?.sourceNode?.type || 'atc',
          nodeLevel: item.extra?.sourceNode?.level || item.extra?.level || '',
          nodeKey: item.extra?.sourceNode?.nodeKey || item.extra?.node_key || '',
          nodeLabel: item.zh || item.en || nodeCode,
        });
        return { navigated: true };
      }
    }

    setSelectedItem(item);
    return { navigated: false };
  }, [handleSearch, results, selectedItem]);

  const handleTreeSelect = useCallback(
    async (node) => {
      const nodeCode = String(node?.code || '').trim();
      if (!nodeCode) return { navigated: false };

      setKeyword(node?.label || node?.zh || nodeCode);
      setField('all');
      setSearchError('');
      setShowLoadingFalse();

      const childrenResults = mapMedicationTreeChildrenToResults(node);
      if (childrenResults.length > 0) {
        abortRef.current?.abort();
        setResults(childrenResults);
        setSelectedItem(null);
        setResultHistory([]);
        return { navigated: true };
      }

      await handleSearch('', 'node_self', 'MEDICATION', {
        nodeCode,
        nodeType: node?.nodeType || node?.type || 'atc',
        nodeLevel: node?.level || '',
        nodeKey: node?.nodeKey || '',
        nodeLabel: node?.label || node?.zh || '',
      });

      return { navigated: false };
    },
    [handleSearch, setField, setKeyword]
  );

  function setShowLoadingFalse() {
    setSearchLoading(false);
  }

  const clearSearch = useCallback(() => {
    abortRef.current?.abort();

    setKeyword('');
    setField('all');
    setResults([]);
    setSelectedItem(null);
    setResultHistory([]);
    setSearchError('');
    setSearchLoading(false);
  }, [setField, setKeyword]);

  const goBackResultsLevel = useCallback(() => {
    let didGoBack = false;

    setResultHistory((prev) => {
      if (prev.length === 0) return prev;

      const last = prev[prev.length - 1];
      setResults(Array.isArray(last.results) ? last.results : []);
      setSelectedItem(last.selectedItem || null);
      didGoBack = true;

      return prev.slice(0, -1);
    });

    return didGoBack;
  }, []);

  return {
    results,
    selectedItem,
    setSelectedItem,
    searchLoading,
    searchError,
    setSearchError,
    handleSearch,
    handleTreeSelect,
    handleResultDrillDown,
    clearSearch,
    goBackResultsLevel,
    canGoBackResultsLevel: resultHistory.length > 0,
    resultHistory,
    setResults,
  };
}
