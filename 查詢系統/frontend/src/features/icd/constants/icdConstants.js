export const ICD_DATA_SOURCE_LINKS = {
  ICD9: 'https://www.cms.gov/medicare/coding-billing/icd-10-codes/icd-9-cm-diagnosis-procedure-codes-abbreviated-and-full-code-titles',
  ICD10: 'https://www.nhi.gov.tw/ch/cp-6071-469da-3051-1.html',
  ICD11: 'https://icd.who.int/browse/2026-01/mms/zh',
};

export const ICD_SEARCHABLE_FIELDS = ['all', 'code', 'en', 'zh', 'cn'];

export function getSafeIcdSearchField(field) {
  return ICD_SEARCHABLE_FIELDS.includes(field) ? field : 'all';
}

export function getIcdFieldDisplayLabel(field) {
  switch (getSafeIcdSearchField(field)) {
    case 'code':
      return '代碼';
    case 'en':
      return '英文';
    case 'zh':
      return '繁中';
    case 'cn':
      return '簡中';
    case 'all':
    default:
      return '全部欄位';
  }
}
