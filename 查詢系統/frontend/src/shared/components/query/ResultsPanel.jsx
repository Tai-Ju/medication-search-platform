import ResultCard from '../ResultCard';

export default function ResultsPanel({
  showFavoritesOnly,
  searchLoading,
  searchError,
  favoriteLoading,
  favoriteError,
  displayResults,
  displayCount,
  selectedItem,
  favoriteMap,
  activeTab,
  canGoBackResultsLevel,
  onGoBack,
  onRetry,
  onSelectItem,
  onToggleFavorite,
  breadcrumb = [],
}) {
  const breadcrumbText =
    Array.isArray(breadcrumb) && breadcrumb.length > 0
      ? breadcrumb.join(' > ')
      : showFavoritesOnly
        ? `${activeTab} 收藏`
        : `${activeTab} 根層級`;

  const handleGoBackClick = () => {
    if (showFavoritesOnly || !canGoBackResultsLevel) return;
    onGoBack?.();
  };

  const emptyTitle = showFavoritesOnly ? `目前 ${activeTab} 沒有收藏項目` : '尚未顯示結果';
  const emptyHint = showFavoritesOnly
    ? '可以先將常用代碼加入收藏，之後會顯示在這裡。'
    : '可先使用上方搜尋，或從左側 Classification tree 選擇節點。';

  return (
    <section
      className="results-panel panel-shell"
      onContextMenu={(e) => {
        if (showFavoritesOnly || !canGoBackResultsLevel) return;
        e.preventDefault();
        onGoBack?.();
      }}
      title={
        showFavoritesOnly
          ? '目前為收藏模式'
          : canGoBackResultsLevel
            ? '可使用返回上一層按鈕，或在 RESULTS 區塊按右鍵返回上一層'
            : '目前已在最上層'
      }
    >
      <div className="panel-title-row results-title-row">
        <div className="results-title-left">
          <div className="panel-kicker">{showFavoritesOnly ? 'Favorite items' : 'Search results'}</div>
          <h3>{showFavoritesOnly ? 'Favorites' : 'Results'}</h3>

          <div className="results-hint">
            {showFavoritesOnly
              ? '已收藏項目會集中顯示在這裡'
              : 'Step 2 · 查看結果清單，點選一筆資料後會在右側顯示詳細內容'}
          </div>

          <div className="results-breadcrumb" title={breadcrumbText}>
            {breadcrumbText}
          </div>
        </div>

        <div className="results-title-right">
          <span className="panel-count">Total {displayCount} 筆</span>

          {!showFavoritesOnly && (
            <button
              type="button"
              className="retry-btn result-back-btn"
              onClick={handleGoBackClick}
              disabled={!canGoBackResultsLevel}
            >
              返回上一層
            </button>
          )}
        </div>
      </div>

      {searchError && !showFavoritesOnly && (
        <div className="status-box status-error">
          <span>{searchError}</span>
          <button type="button" className="retry-btn" onClick={onRetry}>
            重試
          </button>
        </div>
      )}

      {favoriteLoading && <div className="status-box status-loading">收藏資料載入中...</div>}
      {favoriteError && <div className="status-box status-error">{favoriteError}</div>}

      <div className="results-list compact-results-list">
        {!searchLoading && displayResults.length === 0 ? (
          <div className="empty-box empty-box-stack">
            <div className="empty-box-title">{emptyTitle}</div>
            <div className="empty-box-subtext">{emptyHint}</div>
          </div>
        ) : (
          displayResults.map((item) => {
            const key = `${item.codeSystem}_${item.code}_${item._id || 'fav'}`;
            const isFavorite = !!favoriteMap[`${item.codeSystem}_${item.code}`];

            return (
              <ResultCard
                key={key}
                item={item}
                selected={
                  selectedItem?._id === item._id ||
                  (selectedItem?.code === item.code &&
                    selectedItem?.codeSystem === item.codeSystem)
                }
                isFavorite={isFavorite}
                onSelect={() => onSelectItem(item)}
                onToggleFavorite={() => onToggleFavorite(item)}
              />
            );
          })
        )}
      </div>
    </section>
  );
}
