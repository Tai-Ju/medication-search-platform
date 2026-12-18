import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';

import { useTree } from './useTree';
import { useFavorites } from './useFavorites';
import { useMappings, EMPTY_MAPPINGS } from './useMappings';
import { useOutsideDismiss } from '../../../shared/hooks/useOutsideDismiss';
import { useRouteBootstrap } from '../../../shared/hooks/useRouteBootstrap';
import { findNodePath } from '../../../shared/utils/treePath';
import {
  getFieldDisplayLabel,
  getSafeSearchField,
  DATA_SOURCE_LINKS,
} from '../../../shared/constants/terminology';
import { buildSystemPath, normalizeSystemToTab } from '../../../shared/utils/systemRouting';

function getNodeDisplayLabel(node) {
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

export function useTerminologyWorkbench(moduleConfig, useSearchHook) {
  const { system, code } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const internalRoutePathRef = useRef('');
  const lastBootstrappedPathRef = useRef('');
  const userMenuRef = useRef(null);

  const [keyword, setKeyword] = useState('');
  const [field, setField] = useState('all');
  const [activeTab, setActiveTab] = useState(moduleConfig.defaultTab);
  const [loincHierarchy, setLoincHierarchy] = useState('component_by_system');
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);

  const routeCode = useMemo(() => decodeURIComponent(code || ''), [code]);
  const safeField = getSafeSearchField(field, activeTab);

  const {
    treeData,
    treeLoading,
    treeError,
    reloadTree,
    loadChildren,
    hasLoadedChildren,
    loadingNodeKeys,
    ensureTreeLoaded,
    hasAttemptedRootLoad,
    shouldShowManualRootLoad,
  } = useTree(activeTab, loincHierarchy);

  const {
    favoriteMap,
    favoriteItems,
    favoriteCount,
    favoriteLoading,
    favoriteError,
    toggleFavorite,
  } = useFavorites();

  const {
    results,
    setResults,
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
    canGoBackResultsLevel,
    resultHistory,
  } = useSearchHook({
    activeTab,
    keyword,
    field,
    setKeyword,
    setField,
    loincHierarchy,
  });

  const { mappingResult, setMappingResult } = useMappings(selectedItem);

  useOutsideDismiss(userMenuRef, () => setShowUserDropdown(false));

  const currentPathNodes = useMemo(() => {
    if (!routeCode || !Array.isArray(treeData) || treeData.length === 0) return [];
    return findNodePath(treeData, routeCode);
  }, [treeData, routeCode]);

  const expandedCodes = useMemo(() => {
    return currentPathNodes
      .map((node) => String(node?.code || '').trim())
      .filter(Boolean);
  }, [currentPathNodes]);

  const breadcrumb = useMemo(() => {
    if (!Array.isArray(currentPathNodes) || currentPathNodes.length === 0) {
      return [activeTab];
    }

    return currentPathNodes.map(getNodeDisplayLabel).filter(Boolean);
  }, [activeTab, currentPathNodes]);

  const favoriteResults = useMemo(() => {
    return favoriteItems.filter((item) => item.codeSystem === activeTab);
  }, [favoriteItems, activeTab]);

  const displayResults = showFavoritesOnly ? favoriteResults : results;
  const displayCount = displayResults.length;
  const selectedCode = routeCode;
  const moduleTabs = moduleConfig.tabs || [];

  const resetQueryState = useCallback(() => {
    setLoincHierarchy('component_by_system');
    setKeyword('');
    setField('all');
    clearSearch();
    setSelectedItem(null);
    setSearchError('');
    setShowFavoritesOnly(false);
    setMappingResult(EMPTY_MAPPINGS);
  }, [clearSearch, setMappingResult, setSearchError, setSelectedItem]);

  const runSafeSearch = useCallback(() => {
    setShowFavoritesOnly(false);
    const effectiveField = getSafeSearchField(field, activeTab);

    handleSearch(keyword.trim(), effectiveField, activeTab);
  }, [activeTab, field, handleSearch, keyword, loincHierarchy]);

  const handleGoBackResultsLevel = useCallback(() => {
    if (!canGoBackResultsLevel || resultHistory.length === 0) return;

    const currentEntry = resultHistory[resultHistory.length - 1];

    const parentCode =
      currentEntry?.parentCode ||
      currentEntry?.node?.parentCode ||
      currentEntry?.node?.parent ||
      currentPathNodes[currentPathNodes.length - 2]?.code ||
      '';

    const didGoBack = goBackResultsLevel();
    if (!didGoBack) return;

    const targetPath = parentCode
      ? buildSystemPath(activeTab, parentCode)
      : buildSystemPath(activeTab);

    internalRoutePathRef.current = targetPath;
    navigate(targetPath);
  }, [
    activeTab,
    canGoBackResultsLevel,
    currentPathNodes,
    goBackResultsLevel,
    navigate,
    resultHistory,
  ]);

  const handleTabChange = useCallback(
    (tab) => {
      if (!moduleTabs.includes(tab)) return;

      setActiveTab(tab);
      resetQueryState();
      navigate(buildSystemPath(tab));
    },
    [moduleTabs, navigate, resetQueryState]
  );

  const handleClickResult = useCallback(
    async (item) => {
      const itemCode = item?.code || '';

      if (showFavoritesOnly) {
        setSelectedItem(item);

        if (itemCode) {
          const targetPath = buildSystemPath(activeTab, itemCode);
          internalRoutePathRef.current = targetPath;
          navigate(targetPath);
        }
        return;
      }

      const drillResult = await handleResultDrillDown(item);

      if (itemCode) {
        const targetPath = buildSystemPath(activeTab, itemCode);
        internalRoutePathRef.current = targetPath;
        navigate(targetPath, {
          state: { drillNavigated: Boolean(drillResult?.navigated) },
        });
      }
    },
    [activeTab, handleResultDrillDown, navigate, setSelectedItem, showFavoritesOnly]
  );

  const handleTreeSelectWithRoute = useCallback(
    async (node) => {
      await handleTreeSelect(node);

      const nodeCode = node?.code || '';
      if (nodeCode) {
        const targetPath = buildSystemPath(activeTab, nodeCode);
        internalRoutePathRef.current = targetPath;
        navigate(targetPath);
      }
    },
    [activeTab, handleTreeSelect, navigate]
  );

  const handleToggleFavoriteFromCard = useCallback(
    async (item) => {
      await toggleFavorite(item);

      if (
        showFavoritesOnly &&
        selectedItem?.code === item.code &&
        selectedItem?.codeSystem === item.codeSystem &&
        favoriteMap[`${item.codeSystem}_${item.code}`]
      ) {
        setSelectedItem(null);
      }
    },
    [favoriteMap, selectedItem, setSelectedItem, showFavoritesOnly, toggleFavorite]
  );

  const handleOpenDataSource = useCallback(() => {
    const sourceUrl = DATA_SOURCE_LINKS[activeTab];
    if (!sourceUrl) {
      window.alert(`目前 ${activeTab} 尚未設定資料來源連結`);
      return;
    }

    window.open(sourceUrl, '_blank', 'noopener,noreferrer');
  }, [activeTab]);

  useRouteBootstrap({
    locationPathname: location.pathname,
    routeCode,
    treeData,
    activeTab,
    handleSearch,
    setField,
    setKeyword,
    setResults,
    setSelectedItem,
    setSearchError,
    setShowFavoritesOnly,
    internalRoutePathRef,
    lastBootstrappedPathRef,
  });

  useEffect(() => {
    if (activeTab === 'LOINC' && field !== 'all') {
      setField('all');
    }
  }, [activeTab, field]);

  useEffect(() => {
    const targetTab = normalizeSystemToTab(system);
    if (!targetTab || !moduleTabs.includes(targetTab)) return;
    if (activeTab !== targetTab) setActiveTab(targetTab);
  }, [system, moduleTabs, activeTab]);

  const clearAndNavigateToRoot = useCallback(() => {
    setShowFavoritesOnly(false);
    clearSearch();
    navigate(buildSystemPath(activeTab));
  }, [activeTab, clearSearch, navigate]);

  const handleLoincHierarchyChange = useCallback((nextHierarchy) => {
    setLoincHierarchy(nextHierarchy || 'component_by_system');
    setKeyword('');
    setField('all');
    clearSearch();
    setSelectedItem(null);
    setSearchError('');
    setShowFavoritesOnly(false);
    setMappingResult(EMPTY_MAPPINGS);
    navigate(buildSystemPath('LOINC'));
  }, [clearSearch, navigate, setMappingResult, setSearchError, setSelectedItem, setShowFavoritesOnly]);

  return {
    keyword,
    setKeyword,
    field,
    setField,
    safeField,
    activeTab,
    loincHierarchy,
    showFavoritesOnly,
    setShowFavoritesOnly,
    showUserDropdown,
    setShowUserDropdown,
    userMenuRef,

    treeData,
    treeLoading,
    treeError,
    reloadTree,
    loadChildren,
    hasLoadedChildren,
    loadingNodeKeys,
    ensureTreeLoaded,
    hasAttemptedRootLoad,
    shouldShowManualRootLoad,

    favoriteMap,
    favoriteCount,
    favoriteLoading,
    favoriteError,
    favoriteResults,
    toggleFavorite,

    results,
    displayResults,
    displayCount,
    selectedItem,
    mappingResult,
    searchLoading,
    searchError,

    expandedCodes,
    selectedCode,
    breadcrumb,
    canGoBackResultsLevel,
    resultHistory,
    moduleTabs,

    safeFieldLabel: getFieldDisplayLabel(safeField, activeTab, loincHierarchy),

    runSafeSearch,
    clearAndNavigateToRoot,
    handleTabChange,
    handleClickResult,
    handleTreeSelectWithRoute,
    handleToggleFavoriteFromCard,
    handleOpenDataSource,
    handleGoBackResultsLevel,
    handleLoincHierarchyChange,
  };
}