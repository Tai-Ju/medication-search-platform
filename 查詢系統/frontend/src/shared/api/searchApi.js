import { searchIcdCodes } from '../../features/icd/api/icdSearchApi';
import { searchLoincCodes } from '../../features/loinc/api/loincSearchApi';
import { searchMedicationCodes } from '../../features/medication/api/medicationSearchApi';

export function searchCodes(payload, signal) {
  const type = String(payload?.type || 'ICD10').toUpperCase();

  if (type === 'LOINC') return searchLoincCodes(payload, signal);
  if (type === 'MEDICATION' || type === 'DRUG') return searchMedicationCodes(payload, signal);

  return searchIcdCodes(payload, signal);
}
