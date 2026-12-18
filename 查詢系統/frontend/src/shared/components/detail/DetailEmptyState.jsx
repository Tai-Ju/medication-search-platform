export function EmptyDetailPanel() {
  return (
    <aside className="detail-panel">
      <div className="detail-card panel-shell">
        <div className="empty-box">請先從搜尋結果選擇一筆資料</div>
      </div>
    </aside>
  );
}

export function BranchDetailPanel({ system }) {
  return (
    <aside className="detail-panel">
      <div className="detail-card panel-shell detail-empty-card">
        <div className="empty-box detail-empty-box">
          {system === 'LOINC'
            ? '請從 Results 點選最底下的 LOINC code'
            : system === 'MEDICATION' || system === 'DRUG'
              ? '請點選最底下的藥物 code'
              : '請點選最底下的 ICD code'}
        </div>
      </div>
    </aside>
  );
}
