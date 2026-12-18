import { useCallback, useEffect } from 'react';
import { searchCodes } from '../api/searchApi';
import { normalizeTreeNodeToResult, sortResultsForCodeSystem } from '../utils/searchHelpers';
import { findNodePath } from '../utils/treePath';
import { getNodeLabel } from '../utils/nodeLabel';

export function useRouteBootstrap({
  locationPathname,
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
}) {
  const bootstrapFromRoute = useCallback(async () => {
    const currentPath = locationPathname;

    if (internalRoutePathRef.current && internalRoutePathRef.current === currentPath) {
      internalRoutePathRef.current = '';
      lastBootstrappedPathRef.current = currentPath;
      return;
    }

    if (lastBootstrappedPathRef.current === currentPath) {
      return;
    }

    if (!routeCode) {
      lastBootstrappedPathRef.current = currentPath;
      return;
    }

    if (!Array.isArray(treeData) || treeData.length === 0) return;

    const pathNodes = findNodePath(treeData, routeCode);
    const currentNode = pathNodes[pathNodes.length - 1] || null;
    const parentNode = pathNodes.length >= 2 ? pathNodes[pathNodes.length - 2] : null;

    if (!currentNode) {
      setSearchError(`找不到代碼：${routeCode}`);
      return;
    }

    try {
      setShowFavoritesOnly(false);
      setKeyword(routeCode);
      setSearchError('');

      if (activeTab === 'MEDICATION' && Array.isArray(currentNode.children) && currentNode.children.length > 0) {
        const normalizedChildren = sortResultsForCodeSystem(
          'MEDICATION',
          currentNode.children.map((child) => ({
            ...normalizeTreeNodeToResult(child, 'MEDICATION'),
            type: Array.isArray(child.children) && child.children.length > 0 ? 'atc_group' : 'atc_term',
            extra: {
              ...normalizeTreeNodeToResult(child, 'MEDICATION').extra,
              node_type: Array.isArray(child.children) && child.children.length > 0 ? 'atc_group' : 'atc_term',
              nodeType: Array.isArray(child.children) && child.children.length > 0 ? 'atc_group' : 'atc_term',
              type: Array.isArray(child.children) && child.children.length > 0 ? 'atc_group' : 'atc_term',
              has_children: Array.isArray(child.children) && child.children.length > 0,
              child_count: Array.isArray(child.children) ? child.children.length : 0,
              sourceNode: child,
            },
          }))
        );

        setField('tree_children');
        setKeyword(currentNode.code || getNodeLabel(currentNode) || routeCode);
        setShowFavoritesOnly(false);
        setResults(normalizedChildren);
        setSelectedItem(null);
        lastBootstrappedPathRef.current = currentPath;
        return;
      }

      if (activeTab === 'MEDICATION') {
        setField('node_self');
        setKeyword(currentNode.code || getNodeLabel(currentNode) || routeCode);
        setShowFavoritesOnly(false);
        await handleSearch('', 'node_self', 'MEDICATION', {
          nodeKey: currentNode.nodeKey || '',
          nodeCode: currentNode.code || routeCode,
          nodeLabel: getNodeLabel(currentNode),
          nodeType: currentNode.nodeType || currentNode.type || 'atc',
          nodeLevel: Number(currentNode.level || 0),
        });
        lastBootstrappedPathRef.current = currentPath;
        return;
      }

      if (parentNode) {
        if (activeTab === 'LOINC' && Array.isArray(parentNode.children)) {
          const normalizedChildren = sortResultsForCodeSystem(
            'LOINC',
            parentNode.children.map((child) =>
              normalizeTreeNodeToResult(child, 'LOINC')
            )
          );

          setField('tree_children');
          setKeyword(parentNode.code || getNodeLabel(parentNode) || routeCode);
          setShowFavoritesOnly(false);
          setResults(normalizedChildren);
          setSelectedItem(normalizedChildren.length > 0 ? normalizedChildren[0] : null);
        } else {
          setField('tree_children');

          await handleSearch(parentNode.code, 'tree_children', activeTab, {
            nodeKey: parentNode.nodeKey || '',
            nodeCode: parentNode.code || '',
            nodeLabel: getNodeLabel(parentNode),
            nodeType: parentNode.nodeType || parentNode.type || '',
            nodeLevel: Number(parentNode.level || 0),
          });
        }
      } else {
        setField('node_self');
      }

      try {
        const detailField = currentNode.code ? 'code' : 'node_self';
        const detailData = await searchCodes({
          keyword: currentNode.code || '',
          field: detailField,
          type: activeTab,
          nodeKey: currentNode.nodeKey || '',
          nodeCode: currentNode.code || '',
          nodeLabel: getNodeLabel(currentNode),
          nodeType: currentNode.nodeType || currentNode.type || '',
          nodeLevel: Number(currentNode.level || 0),
        });

        const detailItem = Array.isArray(detailData?.results)
          ? detailData.results[0]
          : null;

        if (detailItem) {
          setSelectedItem(detailItem);
        } else if (activeTab === 'LOINC') {
          setSelectedItem(normalizeTreeNodeToResult(currentNode, 'LOINC'));
        } else {
          setSelectedItem(null);
        }
      } catch (detailError) {
        console.error('bootstrapFromRoute detail load error:', detailError);
        if (activeTab === 'LOINC') {
          setSelectedItem(normalizeTreeNodeToResult(currentNode, 'LOINC'));
        } else {
          throw detailError;
        }
      }

      lastBootstrappedPathRef.current = currentPath;
    } catch (error) {
      console.error('bootstrapFromRoute error:', error);
      setSearchError(error.message || '路由初始化失敗');
    }
  }, [
    locationPathname,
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
  ]);

  useEffect(() => {
    bootstrapFromRoute();
  }, [bootstrapFromRoute]);
}
