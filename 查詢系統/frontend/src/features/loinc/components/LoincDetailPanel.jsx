import DetailMetaRow from '../../../shared/components/detail/DetailMetaRow';
import { getLoincMeta } from './detail/loincDetailHelpers';

function LoincInfoRow({ label, value }) {
  if (!value) return null;

  return (
    <div className="loinc-info-row">
      <div className="loinc-info-label">{label}</div>
      <div className="loinc-info-value">{value}</div>
    </div>
  );
}

function LoincMetaCard({ label, value }) {
  if (!value) return null;

  return (
    <div className="loinc-meta-card">
      <div className="loinc-meta-card-label">{label}</div>
      <div className="loinc-meta-card-value">{value}</div>
    </div>
  );
}

function LoincNameCard({ label, value, className = '' }) {
  if (!value) return null;

  return (
    <div className={`loinc-name-card ${className}`.trim()}>
      <div className="loinc-name-card-label">{label}</div>
      <div className="loinc-name-card-value">{value}</div>
    </div>
  );
}

export default function LoincDetailPanel({ item, isFavorite, onToggleFavorite }) {
  const loincMeta = getLoincMeta(item);

  return (
    <aside className="detail-panel">
      <section className="detail-card panel-shell">
        <DetailMetaRow
          system="LOINC"
          code={item?.code}
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
        />

        <div className="detail-top-header loinc-detail-hero">
          <div className="detail-top-main">
            <div className="detail-top-label">LOINC Code</div>
            <div className="detail-top-code">{loincMeta.loincNum}</div>
          </div>
        </div>

        <div className="detail-section-block detail-section-block-tight loinc-name-section">
          <div className="loinc-name-grid loinc-name-grid-single">
            <LoincNameCard label="English" value={loincMeta.componentEn} className="loinc-name-card-wide" />
            <LoincNameCard label="简中" value={loincMeta.componentZhHans} />
            <LoincNameCard label="繁中" value={loincMeta.componentZhHant} />
          </div>
        </div>

        <div className="detail-section-block detail-section-block-tight">
          <div className="loinc-meta-grid">
            <LoincMetaCard label="System" value={loincMeta.system} />
            <LoincMetaCard label="Scale Type" value={loincMeta.scaleTyp} />
            <LoincMetaCard label="Property" value={loincMeta.property} />
            <LoincMetaCard label="Time Aspect" value={loincMeta.timeAspect} />
            <LoincMetaCard label="Method" value={loincMeta.methodTyp} />
            <LoincMetaCard label="Class" value={loincMeta.classType} />
          </div>
        </div>

        <div className="detail-section-block">
          <div className="detail-section-title">LOINC Detail</div>
          <div className="loinc-info-list">
            <LoincInfoRow label="Component" value={loincMeta.componentEn} />
            <LoincInfoRow label="Component 繁中" value={loincMeta.componentZhHant} />
            <LoincInfoRow label="Short Name" value={loincMeta.shortName} />
            <LoincInfoRow label="Long Common Name" value={loincMeta.longCommonName} />
            <LoincInfoRow label="Definition" value={loincMeta.definition} />
            <LoincInfoRow label="Property 說明" value={loincMeta.propertyZh} />
            <LoincInfoRow label="System 說明" value={loincMeta.systemZh} />
            <LoincInfoRow label="Method 說明" value={loincMeta.methodZh} />
            <LoincInfoRow label="Class 說明" value={loincMeta.classZh} />
            <LoincInfoRow label="Example Units" value={loincMeta.exampleUnits} />
            <LoincInfoRow label="Example UCUM Units" value={loincMeta.exampleUcumUnits} />
            <LoincInfoRow label="Order / Obs" value={loincMeta.orderObs} />
            <LoincInfoRow label="Panel Type" value={loincMeta.panelType} />
            <LoincInfoRow label="Status / Version" value={loincMeta.statusVersion} />
            <LoincInfoRow label="Tree Path" value={loincMeta.treePath} />
            {!loincMeta.isFullTerm ? (
              <div className="tree-loading-inline">
                目前只拿到樹狀節點摘要，請重新點選 Results 的 LOINC code 以載入完整 detail。
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </aside>
  );
}
