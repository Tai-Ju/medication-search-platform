export function normalizeSystemToTab(systemValue = '') {
  const s = String(systemValue || '').toLowerCase();

  if (s === 'icd9') return 'ICD9';
  if (s === 'icd10') return 'ICD10';
  if (s === 'icd11') return 'ICD11';
  if (s === 'loinc') return 'LOINC';
  if (s === 'medication' || s === 'medications' || s === 'drug' || s === 'drugs' || s === 'tfda' || s === 'atc') return 'MEDICATION';

  return null;
}

export function getModuleFromTab(tab = '') {
  if (tab === 'LOINC') return 'LOINC';
  if (tab === 'MEDICATION') return 'MEDICATION';
  return 'ICD';
}

export function buildSystemPath(tab, code = '') {
  const normalizedTab = String(tab || '').toUpperCase();

  if (!code) {
    if (normalizedTab === 'ICD9') return '/icd9';
    if (normalizedTab === 'ICD10') return '/icd10';
    if (normalizedTab === 'ICD11') return '/icd11';
    if (normalizedTab === 'LOINC') return '/loinc';
    if (normalizedTab === 'MEDICATION') return '/medication';
    return '/';
  }

  const safeCode = encodeURIComponent(String(code).trim());

  if (normalizedTab === 'ICD9') return `/icd9/${safeCode}`;
  if (normalizedTab === 'ICD10') return `/icd10/${safeCode}`;
  if (normalizedTab === 'ICD11') return `/icd11/${safeCode}`;
  if (normalizedTab === 'LOINC') return `/loinc/${safeCode}`;
  if (normalizedTab === 'MEDICATION') return `/medication/${safeCode}`;

  return '/';
}
