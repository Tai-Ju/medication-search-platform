import React, { memo, useEffect, useMemo, useState } from 'react';

const HIERARCHY_LABELS = {
  component_by_system: 'Component by system',
  component: 'Component',
  class: 'Class',
  system: 'System',
  method: 'Method',
  document_ontology: 'Document ontology',
  panels: 'Panels',
};

function text(value) {
  return String(value ?? '').trim();
}

function stripParenEnglish(value = '', english = '') {
  const raw = text(value);
  const en = text(english);
  if (!raw) return '';

  const match = raw.match(/^(.+?)（(.+?)）$/);
  if (!match) return raw;

  const primary = text(match[1]);
  const inside = text(match[2]);
  if (!en || inside.toLowerCase() === en.toLowerCase()) return primary;
  return raw;
}

function getNodeDisplayParts(node, activeTab) {
  const code = text(node?.code);
  const en = text(node?.en || node?.name_en);
  const rawZh = text(node?.zh || node?.label || node?.name_zh || node?.text || node?.cn);
  const rawLabel = text(node?.label || rawZh || en || code);

  if (activeTab === 'MEDICATION') {
    const primary = stripParenEnglish(rawZh || rawLabel, en) || en || code;
    const secondary = en && en.toLowerCase() !== primary.toLowerCase() ? en : '';
    return { primary, secondary };
  }

  return {
    primary: rawLabel || en || code,
    secondary: '',
  };
}

function getNodeCount(node) {
  const value = Number(node?.termCount ?? node?.childCount ?? 0);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function isGroupNode(node) {
  return Boolean(
    (Array.isArray(node?.children) && node.children.length > 0) || node?.hasChildren
  );
}

function shouldHideCode(node, activeTab) {
  if (activeTab !== 'LOINC') return false;
  return isGroupNode(node);
}

const TreeNode = memo(function TreeNode({
  node,
  onSelect,
  activeTab,
  expandedCodes = [],
  selectedCode = '',
  loadChildren,
  hasLoadedChildren,
  loadingNodeKeys = {},
  forceOpenNodeKeys,
  forceExpandAll = false,
  depth = 0,
}) {
  const hasChildren = isGroupNode(node);
  const nodeKind = hasChildren ? 'group' : 'term';
  const nodeKey = String(node?.nodeKey || node?.code || '');
  const nodeCode = String(node?.code || '');
  const nodeCount = getNodeCount(node);
  const hideCode = shouldHideCode(node, activeTab);
  const isSelected = selectedCode && selectedCode === nodeCode;
  const isForcedOpen = forceOpenNodeKeys?.has(nodeKey);
  const labelParts = getNodeDisplayParts(node, activeTab);

  const shouldOpenByDefault = useMemo(
    () => forceExpandAll || expandedCodes.includes(nodeCode) || isForcedOpen,
    [expandedCodes, forceExpandAll, isForcedOpen, nodeCode]
  );

  const [open, setOpen] = useState(shouldOpenByDefault);

  useEffect(() => {
    setOpen(shouldOpenByDefault);
  }, [shouldOpenByDefault]);

  useEffect(() => {
    if (!open || activeTab !== 'LOINC' || !hasChildren) return;
    if (hasLoadedChildren?.(node)) return;
    loadChildren?.(node);
  }, [open, activeTab, hasChildren, hasLoadedChildren, loadChildren, node]);

  const isNodeLoading = Boolean(loadingNodeKeys[nodeKey]);

  const handleToggle = async (e) => {
    e.stopPropagation();
    if (!hasChildren) return;

    if (activeTab === 'LOINC' && !open && !hasLoadedChildren?.(node)) {
      await loadChildren?.(node);
    }

    setOpen((prev) => !prev);
  };

  return (
    <div className={`tree-node tree-node-${nodeKind} level-${Number(node?.level || 0)} depth-${depth} ${isSelected ? 'is-selected' : ''}`}>
      <div
        className="tree-label-row"
        style={{
          '--tree-depth': depth,
          '--tree-depth-indent': `${Math.min(depth, 5) * 14}px`,
        }}
      >
        <button
          type="button"
          className={`tree-toggle-btn ${hasChildren ? '' : 'empty'} ${open ? 'open' : ''}`}
          onClick={handleToggle}
          aria-label={open ? '收合節點' : '展開節點'}
        >
          {hasChildren ? (isNodeLoading ? '…' : open ? '⌄' : '›') : ''}
        </button>

        <button
          type="button"
          className={`tree-label-text ${isSelected ? 'selected' : ''} ${hasChildren ? 'has-children' : ''} ${nodeKind}`}
          onClick={() => onSelect?.(node)}
        >
          <span className={`tree-label-mainline ${activeTab === 'MEDICATION' ? 'medication-layout' : ''}`}>
            {activeTab === 'MEDICATION' ? (
              <span className="tree-name-wrap medication-name-wrap">
                <span className="tree-medication-topline">
                  {!hideCode && nodeCode ? <span className="tree-code">{nodeCode}</span> : null}
                  <span className="tree-name tree-name-primary">{labelParts.primary}</span>
                </span>
                {labelParts.secondary ? <span className="tree-name-secondary">{labelParts.secondary}</span> : null}
              </span>
            ) : (
              <>
                {!hideCode && nodeCode ? <span className="tree-code">{nodeCode}</span> : null}
                <span className="tree-name-wrap">
                  <span className="tree-name tree-name-primary">{labelParts.primary}</span>
                  {labelParts.secondary ? <span className="tree-name-secondary">{labelParts.secondary}</span> : null}
                </span>
              </>
            )}
          </span>

          <span className="tree-label-meta">
            {activeTab === 'LOINC' && nodeCount > 0 ? (
              <span className="tree-count-badge">{nodeCount.toLocaleString()}</span>
            ) : null}
            <span className={`tree-node-kind ${nodeKind}`}>{nodeKind}</span>
          </span>
        </button>
      </div>

      {hasChildren && open && (
        <div className="tree-children">
          {Array.isArray(node.children) && node.children.length > 0 ? (
            node.children.map((child, index) => (
              <TreeNode
                key={child.nodeKey || `${child.code || 'node'}-${index}`}
                node={child}
                onSelect={onSelect}
                activeTab={activeTab}
                expandedCodes={expandedCodes}
                selectedCode={selectedCode}
                loadChildren={loadChildren}
                hasLoadedChildren={hasLoadedChildren}
                loadingNodeKeys={loadingNodeKeys}
                forceOpenNodeKeys={forceOpenNodeKeys}
                forceExpandAll={forceExpandAll}
                depth={depth + 1}
              />
            ))
          ) : isNodeLoading ? (
            <div className="tree-loading-inline">載入中...</div>
          ) : (
            <div className="tree-loading-inline">沒有子節點</div>
          )}
        </div>
      )}
    </div>
  );
});

function TreeSidebar({
  title = 'ICD10',
  treeData,
  loading = false,
  error = '',
  onSelect,
  expandedCodes = [],
  selectedCode = '',
  loadChildren,
  hasLoadedChildren,
  loadingNodeKeys = {},
  onLoadRoot,
  showManualRootLoad = false,
  hasAttemptedRootLoad = false,
  loincHierarchy = 'component_by_system',
}) {
  const normalizedTreeData = Array.isArray(treeData)
    ? treeData
    : Array.isArray(treeData?.children)
      ? treeData.children
      : [];

  const hierarchyLabel = HIERARCHY_LABELS[loincHierarchy] || loincHierarchy;
  const subtitle = title === 'LOINC'
    ? `Step 1 · 選擇分類節點（Hierarchy：${hierarchyLabel}）`
    : 'Step 1 · 選擇左側分類節點，將結果顯示在 Search Results';

  return (
    <aside className="tree-panel panel-shell tree-panel-redesign" data-tree-system={title}>
      <div className="panel-title-row sidebar-title-row tree-panel-header">
        <div className="tree-title-wrap">
          <div className="panel-kicker">Classification tree</div>
          <h3>Category browser</h3>
          <div className="tree-header-subtitle">{subtitle}</div>
        </div>
      </div>

      <div className="tree-scroll-area tree-scroll-area-redesign">
        {loading ? (
          <div className="empty-box">載入分類樹中...</div>
        ) : showManualRootLoad ? (
          <div className="empty-box">
            <div>分類樹準備中...</div>
            {error ? <div className="tree-loading-inline" style={{ marginTop: 10 }}>{error}</div> : null}
            {onLoadRoot ? (
              <button type="button" className="retry-btn" onClick={() => onLoadRoot?.({ force: true })}>
                重新載入
              </button>
            ) : null}
          </div>
        ) : normalizedTreeData.length === 0 ? (
          <div className="empty-box tree-empty-state">
            <div>{hasAttemptedRootLoad ? '目前沒有可顯示的分類樹' : '尚未載入分類樹'}</div>
            {error ? <div className="tree-loading-inline" style={{ marginTop: 10 }}>{error}</div> : null}
          </div>
        ) : (
          <div className="tree-list-surface">
            {normalizedTreeData.map((node, index) => (
              <TreeNode
                key={node.nodeKey || `${node.code || 'node'}-${index}`}
                node={node}
                onSelect={onSelect}
                activeTab={title}
                expandedCodes={expandedCodes}
                selectedCode={selectedCode}
                loadChildren={loadChildren}
                hasLoadedChildren={hasLoadedChildren}
                loadingNodeKeys={loadingNodeKeys}
                forceOpenNodeKeys={undefined}
                forceExpandAll={false}
                depth={0}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

export default memo(TreeSidebar);
