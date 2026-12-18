import { apiRequest } from '../../../shared/api/client';

function postSearch(payload, signal) {
  return apiRequest('/api/search', {
    method: 'POST',
    body: JSON.stringify({ type: 'MEDICATION', ...payload }),
    signal,
  });
}

export function searchMedicationCodes(payload, signal) {
  return postSearch(payload, signal);
}
