import '../../../styles/pages/QueryPage.css';
import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';

import CodeTabs from '../../../shared/components/CodeTabs';
import DetailPanel from '../../../shared/components/DetailPanel';
import ResultsPanel from '../../../shared/components/query/ResultsPanel';
import TopBar from '../../../shared/components/query/TopBar';
import TreeSidebar from '../../../shared/components/TreeSidebar';
import { ICD_MODULE_CONFIG } from '../../icd/config/icdModuleConfig';
import { LOINC_MODULE_CONFIG } from '../../loinc/config/loincModuleConfig';
import { MEDICATION_MODULE_CONFIG } from '../../medication/config/medicationModuleConfig';
import { useTerminologyWorkbench } from '../hooks/useTerminologyWorkbench';
import { buildSystemPath } from '../../../shared/utils/systemRouting';
import { getDataVersion } from '../../../shared/api/client';

export default function TerminologyWorkbench({
  role,
  account,
  onLogout,
  moduleConfig,
  SearchHeaderComponent,
  useSearchHook,
  onHome,
}) {
  const navigate = useNavigate();
  const state = useTerminologyWorkbench(moduleConfig, useSearchHook);
  const [dataAsOf, setDataAsOf] = useState('');

  useEffect(() => {
    let alive = true;
    getDataVersion()
      .then((data) => {
        if (alive) setDataAsOf(data?.asOf || '');
      })
      .catch(() => {
        if (alive) setDataAsOf('');
      });
    return () => {
      alive = false;
    };
  }, []);

  const handleModuleNavigation = (nav) => {
    if (nav === 'HOME') {
      onHome?.();
      return;
    }

    if (nav === 'ICD') {
      navigate(buildSystemPath(ICD_MODULE_CONFIG.defaultTab));
      return;
    }

    if (nav === 'LOINC') {
      navigate(buildSystemPath(LOINC_MODULE_CONFIG.defaultTab));
      return;
    }

    if (nav === 'MEDICATION') {
      navigate(buildSystemPath(MEDICATION_MODULE_CONFIG.defaultTab));
    }
  };

  return (
    <div className="query-page">
      <div className="query-shell">
        <div className="sticky-command-shell">
          <TopBar
            account={account}
            role={role}
            activeModule={moduleConfig.moduleName}
            activeTab={state.activeTab}
            favoriteCount={state.favoriteCount}
            showFavoritesOnly={state.showFavoritesOnly}
            showUserDropdown={state.showUserDropdown}
            userMenuRef={state.userMenuRef}
            dataAsOf={dataAsOf}
            onToggleDropdown={() => state.setShowUserDropdown((prev) => !prev)}
            onNavigate={handleModuleNavigation}
            onLogout={() => {
              state.setShowUserDropdown(false);
              onLogout?.();
            }}
          />

          <div className="sticky-search-row">
            <SearchHeaderComponent
              keyword={state.keyword}
              setKeyword={state.setKeyword}
              field={state.safeField}
              setField={state.setField}
              loincHierarchy={state.loincHierarchy}
              onLoincHierarchyChange={state.handleLoincHierarchyChange}
              onSearch={state.runSafeSearch}
              onClear={state.clearAndNavigateToRoot}
              placeholder={moduleConfig.searchPlaceholder}
            />

            <div className="query-toolbar">
              <div className="query-toolbar-row">
                <CodeTabs
                  activeTab={state.activeTab}
                  setActiveTab={state.handleTabChange}
                  tabs={state.moduleTabs}
                />
              </div>

              <div className="query-toolbar-meta">
                <button
                  type="button"
                  className={`meta-chip favorite ${state.showFavoritesOnly ? 'active' : ''}`}
                  onClick={() => state.setShowFavoritesOnly((prev) => !prev)}
                  title="點擊顯示 / 隱藏收藏項目"
                >
                  <span className="meta-chip-label">已收藏</span>
                  <strong>{state.favoriteCount}</strong>
                </button>

                <button
                  type="button"
                  className="meta-chip source"
                  onClick={state.handleOpenDataSource}
                >
                  <span className="meta-chip-label">官方資料來源</span>
                  <strong>{state.activeTab}</strong>
                  <span className="meta-chip-arrow">↗</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="content-layout content-layout-v2">
          <TreeSidebar
            title={state.activeTab}
            treeData={state.treeData}
            loading={state.treeLoading}
            error={state.treeError}
            onSelect={state.handleTreeSelectWithRoute}
            expandedCodes={state.expandedCodes}
            selectedCode={state.selectedCode}
            loadChildren={state.loadChildren}
            hasLoadedChildren={state.hasLoadedChildren}
            loadingNodeKeys={state.loadingNodeKeys}
            onLoadRoot={state.ensureTreeLoaded}
            showManualRootLoad={state.shouldShowManualRootLoad}
            hasAttemptedRootLoad={state.hasAttemptedRootLoad}
            loincHierarchy={state.loincHierarchy}
            breadcrumb={state.breadcrumb}
          />

          <ResultsPanel
            showFavoritesOnly={state.showFavoritesOnly}
            searchLoading={state.searchLoading}
            searchError={state.searchError}
            favoriteLoading={state.favoriteLoading}
            favoriteError={state.favoriteError}
            displayResults={state.displayResults}
            displayCount={state.displayCount}
            selectedItem={state.selectedItem}
            favoriteMap={state.favoriteMap}
            activeTab={state.activeTab}
            canGoBackResultsLevel={state.canGoBackResultsLevel}
            onGoBack={state.handleGoBackResultsLevel}
            onRetry={state.runSafeSearch}
            onSelectItem={state.handleClickResult}
            onToggleFavorite={state.handleToggleFavoriteFromCard}
          />

          <section className="detail-wrap detail-wrap-v2">
            {state.treeError && (
              <div className="status-box status-error detail-status">
                <span>{state.treeError}</span>
                <button
                  type="button"
                  className="retry-btn"
                  onClick={state.reloadTree}
                >
                  重試
                </button>
              </div>
            )}

            <DetailPanel
              item={state.selectedItem}
              mappingResult={state.mappingResult}
              isFavorite={
                state.selectedItem
                  ? !!state.favoriteMap[`${state.selectedItem.codeSystem}_${state.selectedItem.code}`]
                  : false
              }
              onToggleFavorite={() =>
                state.selectedItem && state.handleToggleFavoriteFromCard(state.selectedItem)
              }
            />
          </section>
        </div>
      </div>
    </div>
  );
}
