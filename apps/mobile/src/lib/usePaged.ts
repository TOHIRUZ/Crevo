import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type Page } from './api';

/** Список с подгрузкой по курсору и обновлением жестом «потянуть вниз». */
export function usePaged<T>(path: string | null) {
  const [items, setItems] = useState<T[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);
  const loadingMore = useRef(false);

  const url = (c: string | null) =>
    c
      ? `${path}${path!.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(c)}`
      : path!;

  const reload = useCallback(async () => {
    if (!path) return;
    setRefreshing(true);
    try {
      const page = await api<Page<T>>(path);
      setItems(page.items);
      setCursor(page.nextCursor);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setRefreshing(false);
    }
  }, [path]);

  useEffect(() => {
    setItems(null);
    void reload();
  }, [reload]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const page = await api<Page<T>>(url(cursor));
      setItems((prev) => [...(prev ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(err);
    } finally {
      loadingMore.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, path]);

  return {
    items,
    error,
    refreshing,
    reload,
    loadMore,
    hasMore: Boolean(cursor),
  };
}
