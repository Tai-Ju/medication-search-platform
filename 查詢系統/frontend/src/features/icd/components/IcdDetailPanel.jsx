import { useMemo, useState } from 'react';
import IcdMappingCard, { getIcdSymptomText } from './detail/IcdMappingCard';

function buildOtherMappings(currentSystem, item, mappingResult) {
  const normalizedCurrent = {
    ...item,
    zh: item.zh || item.cn || '',
    cn: item.cn || item.zh || '',
    en: item.en || '',
  };

  const resolvedMappings = {
    ICD9: currentSystem === 'ICD9' ? normalizedCurrent : mappingResult?.icd9 || null,
    ICD10: currentSystem === 'ICD10' ? normalizedCurrent : mappingResult?.icd10 || null,
    ICD11: currentSystem === 'ICD11' ? normalizedCurrent : mappingResult?.icd11 || null,
  };

  return ['ICD9', 'ICD10', 'ICD11']
    .filter((system) => system !== currentSystem)
    .map((system) => ({ key: system, label: system, item: resolvedMappings[system] }));
}

export default function IcdDetailPanel({ item, mappingResult, isFavorite, onToggleFavorite }) {
  const [openMap, setOpenMap] = useState({ ICD9: true, ICD10: true, ICD11: true });
  const currentSystem = String(item?.codeSystem || '').toUpperCase();
  const symptomText = useMemo(() => getIcdSymptomText(item?.code), [item]);
  const otherMappings = buildOtherMappings(currentSystem, item, mappingResult);

  const toggleSection = (key) => {
    setOpenMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <aside className="detail-panel">
      <section className="detail-card panel-shell icd-detail-card">
        <div className="icd-redesign-hero">
          <div className="icd-redesign-accent" aria-hidden="true" />
          <div className="icd-redesign-watermark" aria-hidden="true">
            <span className="icd-redesign-shield">✚</span>
          </div>

          <div className="icd-redesign-topline">
            <div className="detail-meta-left">
              <span className="detail-system-badge">{currentSystem || 'ICD'}</span>
              <span className="detail-code-badge">{item.code || '--'}</span>
            </div>

            <button
              className={`star-btn detail-star icd-redesign-star ${isFavorite ? 'active' : ''}`}
              type="button"
              onClick={onToggleFavorite}
              title={isFavorite ? '取消收藏' : '加入收藏'}
            >
              ☆
            </button>
          </div>

          <div className="detail-top-label">{currentSystem} Code</div>
          <div className="detail-icd-code">{item.code || '--'}</div>
          <div className="detail-icd-title-block detail-icd-title-block-simple">
            <div className="detail-icd-zh">{item.zh || item.cn || item.en || '無名稱'}</div>
            {!!item.en && <div className="detail-icd-en">{item.en}</div>}
          </div>
        </div>

        {symptomText ? (
          <div className="detail-section-block detail-section-block-note">
            <div className="detail-section-title">Clinical Note</div>
            <div className="detail-reading-box">{symptomText}</div>
          </div>
        ) : null}

        {otherMappings.length > 0 ? (
          <>
            <div className="detail-inner-divider" />
            <div className="mapping-inline-list mapping-inline-list-compact">
              {otherMappings.map((mapping) => (
                <IcdMappingCard
                  key={mapping.key}
                  label={mapping.label}
                  item={mapping.item}
                  open={!!openMap[mapping.key]}
                  onToggle={() => toggleSection(mapping.key)}
                />
              ))}
            </div>
          </>
        ) : null}
      </section>
    </aside>
  );
}
