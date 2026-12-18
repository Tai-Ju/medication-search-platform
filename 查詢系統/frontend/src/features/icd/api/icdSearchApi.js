import { apiRequest } from '../../../shared/api/client';

function postSearch(payload, signal) {
  return apiRequest('/api/search', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
}

export function searchIcdCodes(payload, signal) {
  return postSearch(payload, signal);
}

export async function fetchIcdTreeChildren(type, meta = {}, signal) {
  const data = await postSearch(
    {
      keyword: '',
      field: 'tree_children',
      type,
      ...meta,
    },
    signal
  );

  return Array.isArray(data?.results) ? data.results : [];
}

export async function fetchIcdNodeSelf(type, meta = {}, signal) {
  const data = await postSearch(
    {
      keyword: meta.nodeCode || meta.nodeLabel || '',
      field: 'node_self',
      type,
      ...meta,
    },
    signal
  );

  return Array.isArray(data?.results) ? data.results : [];
}
