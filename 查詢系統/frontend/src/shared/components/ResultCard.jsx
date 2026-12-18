function isGroupCode(code, codeSystem, item) {
  const value = String(code || '').trim().toUpperCase();
  const system = String(codeSystem || '').toUpperCase();
  const hasChildren = Boolean(item?.extra?.has_children || item?.extra?.child_count > 0);
  const nodeType = String(item?.extra?.node_type || item?.extra?.type || item?.type || '').toLowerCase();

  if (!value && !hasChildren) return false;

  if (system === 'LOINC') {
    return hasChildren || nodeType === 'loinc_group' || value.startsWith('LP');
  }

  if (system === 'ICD11') {
    if (/^\d{2}(?:-\d+)+$/.test(value)) return true;
  }

  if (system === 'ICD10') {
    if (/^[A-Z]\d{2}(?:\.\d+)?-[A-Z]?\d{2}(?:\.\d+)?$/.test(value)) return true;
  }

  if (system === 'ICD9') {
    if (/^\d{3}(?:\.\d+)?-\d{3}(?:\.\d+)?$/.test(value)) return true;
  }

  return false;
}

export default function ResultCard({
  item,
  selected = false,
  isFavorite = false,
  onSelect,
  onToggleFavorite,
}) {
  if (!item) return null;

  const displayName = item.zh || item.cn || item.en || '無名稱';
  const displayEn = item.en || 'No English title';
  const code = item.code || '--';
  const codeSystem = item.codeSystem || 'CODE';
  const hideCodeBlock = isGroupCode(code, codeSystem, item);
  const pathText = item?.extra?.path_text || '';

  return (
    <div
      className={`result-card compact-result-card ${hideCodeBlock ? 'result-card-no-code' : ''} ${selected ? 'selected' : ''}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.();
        }
      }}
    >
      <div className="result-card-main">
        {!hideCodeBlock && (
          <div className="result-code-wrap compact-result-code-wrap">
            <div className="result-code">{code}</div>
            <div className="result-system-chip">{codeSystem}</div>
          </div>
        )}

        <div className="result-body compact-result-body">
          <div className="result-title-row">
            {hideCodeBlock ? (
              <span className="result-system-chip result-system-chip-inline">{codeSystem}</span>
            ) : null}
            <div className="result-title">{displayName}</div>
          </div>

          <div className="result-subtitle">{displayEn}</div>

          {codeSystem === 'LOINC' && pathText ? (
            <div className="result-path-line">{pathText}</div>
          ) : null}
        </div>
      </div>

      <button
        className={`star-btn result-star-btn ${isFavorite ? 'active' : ''}`}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite?.();
        }}
        title={isFavorite ? '取消收藏' : '加入收藏'}
        aria-label={isFavorite ? '取消收藏' : '加入收藏'}
      >
        ★
      </button>
    </div>
  );
}