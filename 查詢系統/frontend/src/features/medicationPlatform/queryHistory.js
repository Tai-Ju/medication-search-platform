/** R05 進階查詢的欄位與查詢歷史（存在這台電腦的瀏覽器） */
export const ADV_FIELDS = [
  ['all', 'All Field', 'ALL'],
  ['name', '品名', 'NAME'],
  ['ing', '成分', 'ING'],
  ['atc', 'ATC', 'ATC'],
  ['nhi', '健保代碼', 'NHI'],
  ['lic', '許可證字號', 'LIC'],
  ['vendor', '藥商／製造廠', 'VENDOR'],
];
export const HISTORY_KEY = 'medPlatform.queryHistory';

export function readHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
}

export function pushHistory(q, total) {
  if (!q) return;
  try {
    const list = readHistory().filter((h) => h.q !== q);
    list.unshift({ q, total, at: new Date().toISOString() });
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 20)));
  } catch { /* 瀏覽器不讓存就算了 */ }
}

