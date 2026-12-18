import API_BASE, { apiRequest } from '../../shared/api/client';

function qs(params) {
  const u = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '' || v === false) return;
    u.set(k, v === true ? '1' : String(v));
  });
  return u.toString();
}

export const medApi = {
  meta: () => apiRequest('/api/medication/meta'),
  atcTree: () => apiRequest('/api/medication/atc-tree'),
  search: (params) => apiRequest(`/api/medication/search?${qs(params)}`),
  searchKeys: (params) => apiRequest(`/api/medication/search?${qs({ ...params, keysOnly: true })}`),
  item: (code) => apiRequest(`/api/medication/item/${encodeURIComponent(code)}`),
  check: (codes) => apiRequest('/api/medication/check', { method: 'POST', body: JSON.stringify({ codes }) }),
  fhir: (code) => apiRequest(`/api/fhir/Medication/${encodeURIComponent(code)}`),
};

function token() {
  try {
    return JSON.parse(localStorage.getItem('currentSession') || 'null')?.token || '';
  } catch {
    return '';
  }
}

/** 匯出 Excel：body 是 { codes } 或 { query } */
export async function downloadExport(body) {
  const res = await fetch(`${API_BASE}/api/medication/export`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token() ? { Authorization: `Bearer ${token()}` } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).message || msg; } catch { /* 不是 JSON */ }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename\*=UTF-8''([^;]+)/);
  const name = m ? decodeURIComponent(m[1]) : '藥品清單.xlsx';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return Number(res.headers.get('X-Export-Count') || 0);
}

async function downloadResponse(res, fallbackName) {
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg = (await res.json()).message || msg; } catch { /* 不是 JSON */ }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename\*=UTF-8''([^;]+)/);
  const name = m ? decodeURIComponent(m[1]) : fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return name;
}

/** 學術部格式（藥品清單＋送查列＋維護檔，zip）：目前查詢條件 */
export async function downloadAcademic(query, caseNo) {
  const res = await fetch(`${API_BASE}/api/medication/export-academic`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}) },
    body: JSON.stringify({ query, caseNo }),
  });
  return downloadResponse(res, '藥品清單.zip');
}

/** 學術部格式：上傳 IFR（.docx）或案件藥物清單（.xlsx） */
export async function downloadCaseFile(file, caseNo) {
  const params = new URLSearchParams({ name: file.name, case: caseNo || '' });
  const res = await fetch(`${API_BASE}/api/medication/case-file?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', ...(token() ? { Authorization: `Bearer ${token()}` } : {}) },
    body: file,
  });
  return downloadResponse(res, '藥品清單.zip');
}

async function jsonResponse(res) {
  let body = null;
  try { body = await res.json(); } catch { /* 不是 JSON */ }
  if (!res.ok) throw new Error(body?.message || `${res.status}`);
  return body;
}

const authHeader = () => (token() ? { Authorization: `Bearer ${token()}` } : {});

/** R17：上傳檔只解析，回傳 CM 確認畫面用的列 */
export async function previewCaseFile(file, caseNo) {
  const params = new URLSearchParams({ name: file.name, case: caseNo || '' });
  const res = await fetch(`${API_BASE}/api/medication/case-file/preview?${params}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', ...authHeader() },
    body: file,
  });
  return jsonResponse(res);
}

/** R06：貼上文字，只解析 */
export async function previewCaseText(text, caseNo) {
  const res = await fetch(`${API_BASE}/api/medication/case-text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ text, caseNo, preview: true }),
  });
  return jsonResponse(res);
}

/** R17：CM 確認後的列 → 學術部格式 zip */
export async function downloadCaseRows(rows, caseNo, source) {
  const res = await fetch(`${API_BASE}/api/medication/case-rows`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeader() },
    body: JSON.stringify({ rows, caseNo, source }),
  });
  return downloadResponse(res, '藥品清單.zip');
}
