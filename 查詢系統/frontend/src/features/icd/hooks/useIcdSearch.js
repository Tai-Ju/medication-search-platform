import { useCallback, useRef, useState } from 'react';
import { searchIcdCodes } from '../api/icdSearchApi';
import {
  handleIcdResultDrillDown,
  handleIcdTreeSelect,
} from '../handlers/icdSearchHelpers';
import { sortResultsForCodeSystem } from '../../../shared/utils/searchHelpers';

const SEARCHABLE_FIELDS = ['all', 'code', 'en', 'zh', 'cn'];
const NAVIGATION_FIELDS = ['tree_children', 'node_self'];

function normalizeRequestField(field) {
  if (SEARCHABLE_FIELDS.includes(field) || NAVIGATION_FIELDS.includes(field)) {
    return field;
  }

  return 'all';
}

export function useIcdSearch({ activeTab, keyword, field, setKeyword, setField }) {
  const [results, setResults] = useState([]);
  const [selectedItem, setSelectedItem] = useState(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [resultHistory, setResultHistory] = useState([]);

  const abortRef = useRef(null);

  const pushResultsHistory = useCallback(() => {
    setResultHistory((prev) => [
      ...prev,
      {
        results,
        selectedItem,
        field,
        keyword,
      },
    ]);
  }, [results, selectedItem, field, keyword]);

  const goBackResultsLevel = useCallback(() => {
    let didGoBack = false;

    setResultHistory((prev) => {
      if (prev.length === 0) return prev;

      const last = prev[prev.length - 1];
      didGoBack = true;

      setResults(last.results || []);
      setSelectedItem(last.selectedItem || null);
      setField(last.field || 'all');
      setKeyword(last.keyword || '');
      setSearchError('');

      return prev.slice(0, -1);
    });

    return didGoBack;
  }, [setField, setKeyword]);

  const handleSearch = useCallback(
    async (
      customKeyword = keyword,
      customField = field,
      customType = activeTab,
      extraPayload = {}
    ) => {
      const isNavigationRequest = NAVIGATION_FIELDS.includes(customField);
      const normalizedKeyword = String(customKeyword || '').trim();
      const effectiveField = normalizeRequestField(customField);

      if (!isNavigationRequest && !normalizedKeyword) {
        setResults([]);
        setSelectedItem(null);
        setSearchError('請先輸入關鍵字');
        return;
      }

      try {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        setSearchLoading(true);
        setSearchError('');

        const data = await searchIcdCodes(
          {
            keyword: normalizedKeyword,
            field: effectiveField,
            type: customType,
            ...extraPayload,
          },
          controller.signal
        );

        let list = Array.isArray(data?.results) ? data.results : [];
        list = sortResultsForCodeSystem(customType, list);

        if (
          customType === 'ICD11' &&
          effectiveField === 'tree_children' &&
          list.length === 0
        ) {
          return;
        }

        setResults(list);
        setSelectedItem(list.length > 0 ? list[0] : null);
        setResultHistory([]);
      } catch (err) {
        if (err.name === 'AbortError') return;

        console.error('handleSearch error:', err);
        setResults([]);
        setSelectedItem(null);
        setSearchError(err.message || '搜尋失敗');
      } finally {
        setSearchLoading(false);
      }
    },
    [keyword, field, activeTab]
  );

  const handleResultDrillDown = useCallback(
    async (item) => {
      if (activeTab === 'MEDICATION') {
        setSelectedItem(item);
        return { navigated: false };
      }

      try {
        setSearchLoading(true);
        setSearchError('');

        return await handleIcdResultDrillDown({
          item,
          activeTab,
          setField,
          setResults,
          setSelectedItem,
          pushResultsHistory,
        });
      } catch (error) {
        console.error('handleResultDrillDown error:', error);
        setSearchError(error.message || '結果展開失敗');
        return { navigated: false, error: true };
      } finally {
        setSearchLoading(false);
      }
    },
    [activeTab, pushResultsHistory, setField]
  );

  const handleTreeSelect = useCallback(
    async (node) => {
      try {
        setSearchLoading(true);
        setSearchError('');

        await handleIcdTreeSelect({
          node,
          activeTab,
          handleSearch,
          setKeyword,
          setField,
          setResults,
          setSelectedItem,
        });

        setResultHistory([]);
      } catch (error) {
        console.error('handleTreeSelect error:', error);
        setSearchError(error.message || '分類點選失敗');
      } finally {
        setSearchLoading(false);
      }
    },
    [activeTab, handleSearch, setField, setKeyword]
  );

  const clearSearch = useCallback(() => {
    abortRef.current?.abort();

    setKeyword('');
    setField('all');
    setResults([]);
    setSelectedItem(null);
    setSearchError('');
    setSearchLoading(false);
    setResultHistory([]);
  }, [setField, setKeyword]);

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
