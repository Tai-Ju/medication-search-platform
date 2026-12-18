import {
  ICD_DATA_SOURCE_LINKS,
  ICD_SEARCHABLE_FIELDS,
  getIcdFieldDisplayLabel,
  getSafeIcdSearchField,
} from '../../features/icd/constants/icdConstants';
import {
  LOINC_DATA_SOURCE_LINKS,
  LOINC_HIERARCHY_OPTIONS,
  getLoincFieldDisplayLabel,
} from '../../features/loinc/constants/loincConstants';
import {
  MEDICATION_DATA_SOURCE_LINKS,
  MEDICATION_SEARCHABLE_FIELDS,
  getMedicationFieldDisplayLabel,
  getSafeMedicationSearchField,
} from '../../features/medication/constants/medicationConstants';

export const MODULE_TAB_MAP = {
  ICD: ['ICD11', 'ICD10', 'ICD9'],
  LOINC: ['LOINC'],
  MEDICATION: ['MEDICATION'],
};

export const MODULE_DEFAULT_TAB = {
  ICD: 'ICD10',
  LOINC: 'LOINC',
  MEDICATION: 'MEDICATION',
};

export const DATA_SOURCE_LINKS = {
  ...ICD_DATA_SOURCE_LINKS,
  ...LOINC_DATA_SOURCE_LINKS,
  ...MEDICATION_DATA_SOURCE_LINKS,
};

export const SEARCHABLE_FIELDS = Array.from(new Set([
  ...ICD_SEARCHABLE_FIELDS,
  ...MEDICATION_SEARCHABLE_FIELDS,
]));

export { LOINC_HIERARCHY_OPTIONS };

export function getSafeSearchField(field, activeTab = '') {
  if (activeTab === 'LOINC') return 'all';
  if (activeTab === 'MEDICATION') return getSafeMedicationSearchField(field);
  return getSafeIcdSearchField(field);
}

export function getFieldDisplayLabel(
  field,
  activeTab = '',
  loincHierarchy = 'component_by_system'
) {
  if (activeTab === 'LOINC') return getLoincFieldDisplayLabel(loincHierarchy);
  if (activeTab === 'MEDICATION') return getMedicationFieldDisplayLabel(field);
  return getIcdFieldDisplayLabel(field);
}
