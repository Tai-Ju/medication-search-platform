import { apiRequest } from '../../../shared/api/client';

export function getTree(type, hierarchy, signal, options = {}) {
  const params = new URLSearchParams({
    type: String(type || 'LOINC'),
    hierarchy: String(hierarchy || 'component_by_system'),
  });

  if (options?.parentNodeKey) {
    params.append('parentNodeKey', String(options.parentNodeKey));
  }

  return apiRequest(`/api/tree?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export function getMappings(payload, signal) {
  return apiRequest('/api/mapping', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}