import { useCallback, useEffect, useState } from 'react';

const KEY = 'mp_export_basket';

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/** 匯出清單：跨好幾次查詢勾選，最後合成一個 Excel */
export function useBasket() {
  const [items, setItems] = useState(read);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* 無痕視窗等 */ }
  }, [items]);

  useEffect(() => {
    const onStorage = (e) => { if (e.key === KEY) setItems(read()); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const has = useCallback((key) => items.some((x) => x.key === key), [items]);
  const toggle = useCallback((d) => {
    setItems((list) => (list.some((x) => x.key === d.key)
      ? list.filter((x) => x.key !== d.key)
      : [...list, { key: d.key, name_zh: d.name_zh, name_en: d.name_en }]));
  }, []);
  const addMany = useCallback((rows) => {
    setItems((list) => {
      const seen = new Set(list.map((x) => x.key));
      return [...list, ...rows.filter((d) => !seen.has(d.key)).map((d) => ({ key: d.key, name_zh: d.name_zh, name_en: d.name_en }))];
    });
  }, []);
  const removeMany = useCallback((keys) => {
    const set = new Set(keys);
    setItems((list) => list.filter((x) => !set.has(x.key)));
  }, []);
  const clear = useCallback(() => setItems([]), []);

  return { items, has, toggle, addMany, removeMany, clear };
}
