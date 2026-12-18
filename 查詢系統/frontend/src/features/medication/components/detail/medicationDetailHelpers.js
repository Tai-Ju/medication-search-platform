export function getMedicationMeta(item) {
  const extra = item?.extra || {};
  const nhiCode = extra?.nhi_code || item?.code || '';
  const atcCode = extra?.atc_code || '';

  return {
    code: atcCode || nhiCode || '--',
    displayCode: atcCode || nhiCode || '--',
    displayCodeLabel: atcCode ? 'ATC Code' : '藥物代碼',
    zhName: item?.zh || item?.cn || '',
    enName: item?.en || '',
    ingredient: extra?.ingredient || '',
    nhiCode,
    tfdaCode: extra?.tfda_code || '',
    atcCode,
    licenseNo: extra?.license_no || '',
    manufacturer: extra?.manufacturer || '',
    vendor: extra?.vendor || '',
    dosageForm: extra?.dosage_form || '',
    strength: extra?.strength || '',
    route: extra?.route || '',
    ddd: extra?.ddd || '',
    whoUnit: extra?.who_unit || '',
    whoNote: extra?.who_note || '',
    indication: extra?.indication || '',
    price: extra?.price || '',
    unit: extra?.unit || '',
    effectiveDate: extra?.effective_date || '',
    expiryDate: extra?.expiry_date || '',
    specQuantity: extra?.spec_quantity || '',
    compoundType: extra?.compound_type || '',
    drugCategory: extra?.drug_category || '',
    categoryGroup: extra?.category_group || '',
    reimbursementSection: extra?.reimbursement_section || '',
    rxnorm: Array.isArray(extra?.rxnorm) ? extra.rxnorm : [],
    clinical: extra?.clinical?.rxcui ? extra.clinical : null,
    licenseStatus: extra?.dictionary?.license_status || '',
    nhiStatus: extra?.dictionary?.nhi_status || '',
    dosageUsage: extra?.dictionary?.dosage_usage || '',
    leafletUrl: extra?.dictionary?.leaflet_url || '',
    boxImageUrl: extra?.dictionary?.box_image_url || '',
    appearance: extra?.dictionary?.appearance || '',
    appearanceImageUrl: extra?.dictionary?.appearance_image_url || '',
  };
}

export function splitStoredLinks(value, title) {
  const urls = String(value || '')
    .split(/\s*(?:\||;)\s*/g)
    .map((part) => part.trim())
    .filter((part) => /^https?:\/\//i.test(part));

  return urls.map((url, index) => ({
    url,
    title: urls.length === 1 ? title : `${title} ${index + 1}`,
  }));
}

export function splitMedicationIngredient(value = '') {
  return String(value)
    .split(/\s*\+\s*/g)
    .map((part) => part.trim())
    .filter(Boolean);
}
