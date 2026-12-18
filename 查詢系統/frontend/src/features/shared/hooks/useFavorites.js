import { useCallback, useEffect, useMemo, useState } from 'react';
import { getFavorites, toggleFavoriteApi } from '../api/favoritesApi';

export function useFavorites() {
  const [favoriteMap, setFavoriteMap] = useState({});
  const [favoriteItems, setFavoriteItems] = useState([]);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [favoriteError, setFavoriteError] = useState('');

  const loadFavorites = useCallback(async () => {
    try {
      setFavoriteLoading(true);
      setFavoriteError('');

      const data = await getFavorites();
      const list = Array.isArray(data) ? data : [];
      const map = {};

      for (const item of list) {
        map[`${item.codeSystem}_${item.code}`] = true;
      }

      setFavoriteMap(map);
      setFavoriteItems(list);
    } catch (err) {
      console.error('loadFavorites error:', err);
      setFavoriteError(err.message || '收藏資料載入失敗');
    } finally {
      setFavoriteLoading(false);
    }
  }, []);

  const toggleFavorite = useCallback(async (item) => {
    try {
      setFavoriteError('');

      const data = await toggleFavoriteApi(item);
      const key = `${item.codeSystem}_${item.code}`;

      setFavoriteMap((prev) => {
        const next = { ...prev };

        if (data.favorited) {
          next[key] = true;
        } else {
          delete next[key];
        }

        return next;
      });

      setFavoriteItems((prev) => {
        const exists = prev.some(
          (current) =>
            current.codeSystem === item.codeSystem && current.code === item.code
        );

        if (data.favorited) {
          return exists ? prev : [item, ...prev];
        }

        return prev.filter(
          (current) =>
            !(
              current.codeSystem === item.codeSystem &&
              current.code === item.code
            )
        );
      });

      return data;
    } catch (err) {
      console.error('toggleFavorite error:', err);
      setFavoriteError(err.message || '收藏操作失敗');
      throw err;
    }
  }, []);

  useEffect(() => {
    loadFavorites();
  }, [loadFavorites]);

  const favoriteCount = useMemo(
    () => Object.keys(favoriteMap).length,
    [favoriteMap]
  );

  return {
    favoriteMap,
    favoriteItems,
    favoriteCount,
    favoriteLoading,
    favoriteError,
    loadFavorites,
    toggleFavorite,
  };
}
