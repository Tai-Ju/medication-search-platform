import { apiRequest } from '../../../shared/api/client';

function postSearch(payload, signal) {
  return apiRequest('/api/search', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function searchLoincCodes(payload, signal) {
  return postSearch(payload, signal);
}

export async function fetchLoincTreeChildren(meta = {}, signal) {
  const data = await postSearch(
    {
      keyword: '',
      field: 'tree_children',
      type: 'LOINC',
      ...meta,
    },
    signal
  );

  return Array.isArray(data?.results) ? data.results : [];
}

export async function fetchLoincNodeSelf(meta = {}, signal) {
  const data = await postSearch(
    {
      keyword: meta.nodeCode || meta.nodeLabel || '',
      field: meta.nodeCode ? 'code' : 'node_self',
      type: 'LOINC',
      ...meta,
    },
    signal
  );

  return Array.isArray(data?.results) ? data.results : [];
}


export async function fetchLoincTermDetail(code, meta = {}, signal) {
  const normalizedCode = String(code || meta.nodeCode || '').trim().replace(/\s+/g, '');
  if (!normalizedCode) return null;

  const data = await postSearch(
    {
      keyword: normalizedCode,
      field: 'code',
      type: 'LOINC',
      nodeCode: normalizedCode,
      ...meta,
    },
    signal
  );

  const list = Array.isArray(data?.results) ? data.results : [];
  return list.find((item) => item?.extra?.is_full_loinc_term) || list[0] || null;
}
