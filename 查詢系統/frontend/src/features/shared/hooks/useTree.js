import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getTree } from '../api/terminologyApi';

const TREE_REQUEST_TIMEOUT_MS = 60000;
const ROOT_AUTO_RETRY_DELAY_MS = 300;
const ROOT_AUTO_RETRY_LIMIT = 3;

function normalizeNodes(response) {
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray(response)) return response;
  return [];
}

function mergeChildrenIntoTree(nodes = [], parentNodeKey = '', children = []) {
  return nodes.map((node) => {
    if (String(node?.nodeKey || '') === String(parentNodeKey || '')) {
      return {
        ...node,
        hasChildren: children.length > 0 || Boolean(node?.hasChildren),
        children,
      };
    }

    if (Array.isArray(node?.children) && node.children.length > 0) {
      return {
        ...node,
        children: mergeChildrenIntoTree(node.children, parentNodeKey, children),
      };
    }

    return node;
  });
}

function isAbortError(error) {
  return error?.name === 'AbortError';
}

function createTimedSignal(timeoutMs = TREE_REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    cancel: () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    },
    clear: () => window.clearTimeout(timeoutId),
  };
}

export function useTree(activeTab, loincHierarchy = 'component_by_system') {
  const [treeData, setTreeData] = useState([]);
  const [treeLoading, setTreeLoading] = useState(false);
  const [treeError, setTreeError] = useState('');
  const [loadingNodeKeys, setLoadingNodeKeys] = useState({});
  const [hasAttemptedRootLoad, setHasAttemptedRootLoad] = useState(false);

  const treeCacheRef = useRef({});
  const loincChildrenCacheRef = useRef({});
  const rootLoadedRef = useRef({});
  const rootRequestRef = useRef(null);
  const childRequestsRef = useRef({});
  const rootRetryCountRef = useRef({});
  const rootRetryTimerRef = useRef(null);

  const cacheKey = useMemo(
    () => (activeTab === 'LOINC' ? `LOINC:${loincHierarchy || 'component_by_system'}` : activeTab),
    [activeTab, loincHierarchy]
  );

  const setNodeLoading = useCallback((nodeKey, isLoading) => {
    setLoadingNodeKeys((prev) => {
      const next = { ...prev };
      if (isLoading) next[nodeKey] = true;
      else delete next[nodeKey];
      return next;
    });
  }, []);

  const cancelRootRequest = useCallback(() => {
    if (rootRequestRef.current) {
      rootRequestRef.current.cancel();
      rootRequestRef.current = null;
    }
  }, []);

  const cancelAllChildRequests = useCallback(() => {
    Object.values(childRequestsRef.current).forEach((req) => req?.cancel?.());
    childRequestsRef.current = {};
  }, []);

  const cancelRootRetry = useCallback(() => {
    if (rootRetryTimerRef.current) {
      window.clearTimeout(rootRetryTimerRef.current);
      rootRetryTimerRef.current = null;
    }
  }, []);

  const loadTree = useCallback(async (type, hierarchy, options = {}) => {
    const effectiveCacheKey = type === 'LOINC'
      ? `LOINC:${hierarchy || 'component_by_system'}`
      : type;
    const force = Boolean(options?.force);

    if (!force && treeCacheRef.current[effectiveCacheKey]) {
      setTreeData(treeCacheRef.current[effectiveCacheKey]);
      setTreeError('');
      rootLoadedRef.current[effectiveCacheKey] = true;
      setHasAttemptedRootLoad(true);
      return treeCacheRef.current[effectiveCacheKey];
    }

    cancelRootRequest();
    cancelRootRetry();

    const req = createTimedSignal();
    rootRequestRef.current = req;

    try {
      setTreeLoading(true);
      setTreeError('');
      setHasAttemptedRootLoad(true);

      const response = await getTree(type, hierarchy, req.signal);
      const normalized = normalizeNodes(response);

      treeCacheRef.current[effectiveCacheKey] = normalized;
      rootLoadedRef.current[effectiveCacheKey] = true;
      rootRetryCountRef.current[effectiveCacheKey] = 0;
      setTreeData(normalized);
      return normalized;
    } catch (err) {
      if (!isAbortError(err)) {
        console.error('loadTree error:', err);
      }

      setTreeData([]);
      rootLoadedRef.current[effectiveCacheKey] = false;

      const isTimeout = isAbortError(err);
      const retryCount = rootRetryCountRef.current[effectiveCacheKey] || 0;
      const canRetry = isTimeout && retryCount < ROOT_AUTO_RETRY_LIMIT;

      if (canRetry) {
        rootRetryCountRef.current[effectiveCacheKey] = retryCount + 1;
        setTreeError(`分類樹載入較慢，系統正在自動重試...`);
        rootRetryTimerRef.current = window.setTimeout(() => {
          rootRetryTimerRef.current = null;
          loadTree(type, hierarchy, { force: true, silentRetry: true });
        }, ROOT_AUTO_RETRY_DELAY_MS);
      } else {
        setTreeError(
          isTimeout
            ? `分類樹載入逾時，系統正在自動重試...`
            : err.message || '分類樹載入失敗'
        );
      }
      return [];
    } finally {
      req.clear();
      if (rootRequestRef.current === req) {
        rootRequestRef.current = null;
      }
      setTreeLoading(false);
    }
  }, [cancelRootRequest]);

  const loadChildren = useCallback(
    async (node) => {
      if (activeTab !== 'LOINC') return [];

      const parentNodeKey = String(node?.nodeKey || '').trim();
      if (!parentNodeKey) return [];

      const childCacheKey = `${cacheKey}:${parentNodeKey}`;
      if (loincChildrenCacheRef.current[childCacheKey]) {
        return loincChildrenCacheRef.current[childCacheKey];
      }

      childRequestsRef.current[parentNodeKey]?.cancel?.();
      const req = createTimedSignal();
      childRequestsRef.current[parentNodeKey] = req;

      try {
        setNodeLoading(parentNodeKey, true);
        setTreeError('');

        const response = await getTree('LOINC', loincHierarchy, req.signal, {
          parentNodeKey,
        });

        const normalized = normalizeNodes(response);
        loincChildrenCacheRef.current[childCacheKey] = normalized;

        setTreeData((prev) => {
          const merged = mergeChildrenIntoTree(prev, parentNodeKey, normalized);
          treeCacheRef.current[cacheKey] = merged;
          return merged;
        });

        return normalized;
      } catch (err) {
        if (!isAbortError(err)) {
          console.error('loadChildren error:', err);
        }
        setTreeError(
          isAbortError(err)
            ? '子分類載入逾時，請再點一次展開'
            : err.message || '子節點載入失敗'
        );
        return [];
      } finally {
        req.clear();
        if (childRequestsRef.current[parentNodeKey] === req) {
          delete childRequestsRef.current[parentNodeKey];
        }
        setNodeLoading(parentNodeKey, false);
      }
    },
    [activeTab, cacheKey, loincHierarchy, setNodeLoading]
  );

  const hasLoadedChildren = useCallback(
    (node) => {
      if (activeTab !== 'LOINC') return true;
      const parentNodeKey = String(node?.nodeKey || '').trim();
      if (!parentNodeKey) return true;
      const childCacheKey = `${cacheKey}:${parentNodeKey}`;
      return Boolean(loincChildrenCacheRef.current[childCacheKey]);
    },
    [activeTab, cacheKey]
  );

  const ensureTreeLoaded = useCallback((options = {}) => {
    return loadTree(activeTab, loincHierarchy, options);
  }, [activeTab, loincHierarchy, loadTree]);

  useEffect(() => {
    if (activeTab === 'LOINC') return undefined;
    loadTree(activeTab, loincHierarchy);
    return undefined;
  }, [activeTab, loincHierarchy, loadTree]);

  useEffect(() => {
    cancelRootRequest();
    cancelRootRetry();
    cancelAllChildRequests();

    if (activeTab !== 'LOINC') return;

    setTreeData([]);
    setTreeError('');
    setTreeLoading(false);
    setLoadingNodeKeys({});
    setHasAttemptedRootLoad(false);

    const preloadTimer = window.setTimeout(() => {
      loadTree('LOINC', loincHierarchy, { force: true });
    }, 180);

    return () => window.clearTimeout(preloadTimer);
  }, [loincHierarchy, activeTab, cancelAllChildRequests, cancelRootRequest, cancelRootRetry, loadTree]);

  useEffect(() => () => {
    cancelRootRequest();
    cancelRootRetry();
    cancelAllChildRequests();
  }, [cancelAllChildRequests, cancelRootRequest, cancelRootRetry]);

  const rootLoaded = Boolean(rootLoadedRef.current[cacheKey]);
  const shouldShowManualRootLoad = false;

  return {
    treeData,
    treeLoading,
    treeError,
    loadingNodeKeys,
    loadChildren,
    hasLoadedChildren,
    ensureTreeLoaded,
    hasAttemptedRootLoad,
    shouldShowManualRootLoad,
    reloadTree: () => loadTree(activeTab, loincHierarchy, { force: true }),
  };
}
