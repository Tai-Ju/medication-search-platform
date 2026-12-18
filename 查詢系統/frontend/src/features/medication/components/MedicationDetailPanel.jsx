import { Fragment, useEffect, useState } from 'react';
import DetailMetaRow from '../../../shared/components/detail/DetailMetaRow';
import { searchMedicationCodes } from '../api/medicationSearchApi';
import { getMedicationMeta, splitMedicationIngredient, splitStoredLinks } from './detail/medicationDetailHelpers';

function MedicationIngredientValue({ value }) {
  const parts = splitMedicationIngredient(value);

  if (parts.length <= 1) {
    return <div className="loinc-info-value medication-ingredient-text">{value}</div>;
  }

  return (
    <div className="loinc-info-value medication-ingredient-value">
      <ul className="medication-ingredient-list">
        {parts.map((part, index) => (
          <li key={`${part}-${index}`} className="medication-ingredient-item">
            {part}
          </li>
        ))}
      </ul>
    </div>
  );
}

function referenceLinks(ref) {
  const samples = Array.isArray(ref?.samples) ? ref.samples : [];
  const links = samples
    .filter((sample) => sample?.url)
    .map((sample) => ({
      url: sample.url,
      title: sample.title || sample.url,
    }));

  if (ref?.search_url && Number(ref.total_labels) > links.length) {
    links.push({
      url: ref.search_url,
      title: `查看全部 ${Number(ref.total_labels).toLocaleString('zh-TW')} 份仿單`,
    });
  }

  return links;
}

function MedicationLinkRow({ label, links }) {
  if (!links?.length) return null;

  return (
    <div className="loinc-info-row">
      <div className="loinc-info-label">{label}</div>
      <div className="loinc-info-value">
        <ul className="medication-link-list">
          {links.map((link) => (
            <li key={link.url}>
              <a href={link.url} target="_blank" rel="noreferrer">{link.title}</a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function MedicationInfoRow({ label, value, type = 'text' }) {
  if (!value) return null;

  return (
    <div className={`loinc-info-row ${type === 'ingredient' ? 'medication-ingredient-row' : ''}`.trim()}>
      <div className="loinc-info-label">{label}</div>
      {type === 'ingredient' ? (
        <MedicationIngredientValue value={value} />
      ) : (
        <div className="loinc-info-value">{value}</div>
      )}
    </div>
  );
}

export default function MedicationDetailPanel({ item, isFavorite, onToggleFavorite }) {
  const medicationMeta = getMedicationMeta(item);
  const [sameAtc, setSameAtc] = useState([]);
  const statusText = [medicationMeta.licenseStatus, medicationMeta.nhiStatus].filter(Boolean).join('、');

  useEffect(() => {
    const atc = medicationMeta.atcCode;
    const nhi = medicationMeta.nhiCode;
    if (!/^[A-Z]\d{2}[A-Z]{2}\d{2}$/.test(atc)) {
      setSameAtc([]);
      return undefined;
    }

    const controller = new AbortController();
    searchMedicationCodes(
      { keyword: atc, field: 'same_atc', exclude: nhi },
      controller.signal,
    )
      .then((data) => {
        const peers = Array.isArray(data?.results) ? data.results : [];
        setSameAtc(peers.filter((peer) => peer?.extra?.nhi_code && peer.extra.nhi_code !== nhi));
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return;
        setSameAtc([]);
      });

    return () => controller.abort();
  }, [medicationMeta.atcCode, medicationMeta.nhiCode]);

  return (
    <aside className="detail-panel">
      <section className="detail-card panel-shell">
        <DetailMetaRow
          system="MEDICATION"
          code={medicationMeta.displayCode}
          isFavorite={isFavorite}
          onToggleFavorite={onToggleFavorite}
        />

        <div className="detail-icd-hero detail-icd-hero-simple">
          <div className="detail-top-label">{medicationMeta.displayCodeLabel}</div>
          <div className="detail-icd-code">{medicationMeta.displayCode}</div>
          <div className="detail-icd-title-block detail-icd-title-block-simple">
            <div className="detail-icd-zh">{medicationMeta.zhName || medicationMeta.enName || '無名稱'}</div>
            {!!medicationMeta.enName && <div className="detail-icd-en">{medicationMeta.enName}</div>}
          </div>
        </div>

        <div className="detail-section-block">
          <div className="detail-section-title">Medication Detail</div>
          <div className="loinc-info-list">
            <MedicationInfoRow label="成分" value={medicationMeta.ingredient} type="ingredient" />
            <MedicationInfoRow label="ATC Code" value={medicationMeta.atcCode} />
            {medicationMeta.clinical ? (
              <MedicationInfoRow
                label="臨床藥品 RxCUI"
                value={[medicationMeta.clinical.rxcui, medicationMeta.clinical.name, medicationMeta.clinical.tty].filter(Boolean).join(' ')}
              />
            ) : null}
            {medicationMeta.rxnorm.map((ref) => (
              <Fragment key={ref.rxcui}>
                <MedicationInfoRow
                  label="成分 RxCUI"
                  value={[ref.rxcui, ref.name].filter(Boolean).join(' ')}
                />
                <MedicationLinkRow label="仿單連結" links={referenceLinks(ref)} />
              </Fragment>
            ))}
            <MedicationInfoRow label="NHI Code" value={medicationMeta.nhiCode} />
            <MedicationInfoRow label="TFDA Code" value={medicationMeta.tfdaCode} />
            <MedicationInfoRow label="許可證字號" value={medicationMeta.licenseNo} />
            <MedicationInfoRow label="許可證與健保狀態" value={statusText} />
            <MedicationInfoRow label="劑型" value={medicationMeta.dosageForm} />
            <MedicationInfoRow label="規格" value={medicationMeta.strength} />
            <MedicationInfoRow label="給藥途徑" value={medicationMeta.route} />
            <MedicationInfoRow label="每日約定劑量 DDD" value={medicationMeta.ddd} />
            <MedicationInfoRow label="DDD 單位" value={medicationMeta.whoUnit} />
            <MedicationInfoRow label="WHO 備註" value={medicationMeta.whoNote} />
            <MedicationInfoRow label="製造商" value={medicationMeta.manufacturer} />
            <MedicationInfoRow label="藥商" value={medicationMeta.vendor} />
            <MedicationInfoRow label="藥品類別" value={medicationMeta.drugCategory} />
            <MedicationInfoRow label="分類群組" value={medicationMeta.categoryGroup} />
            <MedicationInfoRow label="規格量" value={medicationMeta.specQuantity} />
            <MedicationInfoRow label="單/複方" value={medicationMeta.compoundType} />
            <MedicationInfoRow label="健保價" value={medicationMeta.price} />
            <MedicationInfoRow label="生效日" value={medicationMeta.effectiveDate} />
            <MedicationInfoRow label="到期日" value={medicationMeta.expiryDate} />
            <MedicationInfoRow label="給付章節" value={medicationMeta.reimbursementSection} />
            <MedicationInfoRow label="適應症" value={medicationMeta.indication} />
            <MedicationInfoRow label="用法用量" value={medicationMeta.dosageUsage} />
            <MedicationInfoRow label="外觀" value={medicationMeta.appearance} />
            <MedicationLinkRow label="台灣仿單" links={splitStoredLinks(medicationMeta.leafletUrl, '開啟仿單')} />
            <MedicationLinkRow label="外盒" links={splitStoredLinks(medicationMeta.boxImageUrl, '開啟外盒')} />
            <MedicationLinkRow label="外觀照片" links={splitStoredLinks(medicationMeta.appearanceImageUrl, '開啟照片')} />
            {sameAtc.length > 0 ? (
              <MedicationInfoRow
                label="相同 ATC"
                value={sameAtc.map((peer) => [peer.extra?.nhi_code, peer.zh || peer.en, peer.extra?.dosage_form].filter(Boolean).join(' ')).join('；')}
              />
            ) : null}
          </div>
        </div>
      </section>
    </aside>
  );
}
