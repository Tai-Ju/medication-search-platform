import { useMemo } from 'react';
import ckdSymptoms from '../../../../assets/ckdSymptoms.json';

export function getIcdSymptomText(code) {
  if (!code) return '';

  if (ckdSymptoms[code]) return ckdSymptoms[code];

  const parts = String(code).split('.');
  if (parts.length > 1) {
    const parentCode = parts[0];
    if (ckdSymptoms[parentCode]) return ckdSymptoms[parentCode];
  }

  return '';
}

export default function IcdMappingCard({ label, item, open, onToggle }) {
  const symptomText = useMemo(() => getIcdSymptomText(item?.code), [item]);

  return (
    <div className="mapping-inline-card">
      <button
        type="button"
        className={`mapping-inline-header ${open ? 'open' : ''}`}
        onClick={onToggle}
      >
        <div className="mapping-inline-header-left">
          <span className="mapping-inline-arrow">{open ? '⌄' : '›'}</span>
          <span className="mapping-inline-system">{label}</span>
        </div>
        <span className="mapping-inline-action">{open ? '收合' : '展開'}</span>
      </button>

      {open &&
        (item ? (
          <div className="mapping-inline-body">
            <div className="mapping-inline-code">{item.code || '--'}</div>
            <div className="mapping-inline-name">{item.zh || item.cn || item.en || '無名稱'}</div>
            {!!item.en && <div className="mapping-inline-en">{item.en}</div>}
            {symptomText ? (
              <>
                <div className="mapping-inline-divider" />
                <div className="mapping-inline-text">{symptomText}</div>
              </>
            ) : null}
          </div>
        ) : (
          <div className="mapping-inline-empty">目前查無對應資料</div>
        ))}
    </div>
  );
}
