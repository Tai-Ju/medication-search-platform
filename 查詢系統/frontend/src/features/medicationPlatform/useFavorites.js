import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../shared/api/client';

// 收藏存在後端 USER_DB.favorites（跟著帳號走，換電腦也在）。藥物的 codeSystem 固定 MEDICATION，code 是網址代碼。
const SYSTEM = 'MEDICATION';

export function useFavorites() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const list = await apiRequest('/api/favorites');
      setItems((Array.isArray(list) ? list : []).filter((x) => x.codeSystem === SYSTEM));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    apiRequest('/api/favorites')
      .then((list) => { if (alive) setItems((Array.isArray(list) ? list : []).filter((x) => x.codeSystem === SYSTEM)); })
      .catch((e) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, []);

  const has = useCallback((key) => items.some((x) => x.code === key), [items]);

  const toggle = useCallback(async (d) => {
    const key = d.key || d.code;
    const was = items.some((x) => x.code === key);
    // 先改畫面，再送後端
    setItems((list) => (was
      ? list.filter((x) => x.code !== key)
      : [{ code: key, codeSystem: SYSTEM, zh: d.name_zh || d.zh || '', en: d.name_en || d.en || '', createdAt: new Date().toISOString() }, ...list]));
    try {
      await apiRequest('/api/favorites/toggle', {
        method: 'POST',
        body: JSON.stringify({ codeSystem: SYSTEM, code: key, zh: d.name_zh || d.zh || '', en: d.name_en || d.en || '' }),
      });
      return !was;
    } catch (e) {
      await load();
      throw e;
    }
  }, [items, load]);

  return { items, has, toggle, reload: load, error };
}
