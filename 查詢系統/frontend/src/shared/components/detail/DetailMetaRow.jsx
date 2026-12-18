export default function DetailMetaRow({ system, code, isFavorite, onToggleFavorite }) {
  return (
    <div className="detail-meta-row">
      <div className="detail-meta-left">
        <span className="detail-system-badge">{system || 'CODE'}</span>
        <span className="detail-code-badge">{code || '--'}</span>
      </div>

      <button
        className={`star-btn detail-star ${isFavorite ? 'active' : ''}`}
        type="button"
        onClick={onToggleFavorite}
        title={isFavorite ? '取消收藏' : '加入收藏'}
      >
        ★
      </button>
    </div>
  );
}
