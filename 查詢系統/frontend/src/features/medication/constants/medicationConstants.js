export const MEDICATION_DATA_SOURCE_LINKS = {
  MEDICATION: 'https://www.fda.gov.tw/',
};

export const MEDICATION_SEARCHABLE_FIELDS = [
  'all',
  'code',
  'ingredient',
  'nhi_code',
  'atc_code',
  'medication_name',
  'vendor_manufacturer',
];

export function getSafeMedicationSearchField(field) {
  return MEDICATION_SEARCHABLE_FIELDS.includes(field) ? field : 'all';
}

export function getMedicationFieldDisplayLabel(field) {
  switch (getSafeMedicationSearchField(field)) {
    case 'ingredient':
      return '成分';
    case 'nhi_code':
      return 'NHI Code';
    case 'atc_code':
      return 'ATC 代碼';
    case 'medication_name':
      return '藥品名稱';
    case 'vendor_manufacturer':
      return '藥商或製造商';
    case 'code':
      return '藥物代碼';
    case 'all':
    default:
      return '全部欄位';
  }
}
