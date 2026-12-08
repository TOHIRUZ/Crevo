'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../../lib/api';
import type { WatchItem, WatchPage } from './format';

type State = { path: string; items: WatchItem[]; cursor: string | null };

/** Список с курсором: первая страница при смене адреса, следующие по more(). path = null: не грузить. */
export function usePaged(path: string | null) {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<{ path: string; err: unknown } | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    api<WatchPage>(path, { auth: true })
      .then(
        (page) =>
          !cancelled &&
          setState({
            path,
            items: page.items,
            cursor: page.nextCursor ?? null,
          }),
      )
      .catch((err: unknown) => !cancelled && setError({ path, err }));
    return () => {
      cancelled = true;
    };
  }, [path]);

  // Данные прошлого адреса (другой фильтр или поиск) не показываем, пока грузится новый.
  const current = state && state.path === path ? state : null;

  const more = useCallback(async () => {
    if (!current?.cursor || busy.current) return;
    busy.current = true;
    setLoading(true);
    const { path: p, cursor } = current;
    try {
      const sep = p.includes('?') ? '&' : '?';
      const page = await api<WatchPage>(
        `${p}${sep}cursor=${encodeURIComponent(cursor)}`,
        { auth: true },
      );
      setState((prev) =>
        prev && prev.path === p
          ? {
              path: p,
              items: [...prev.items, ...page.items],
              cursor: page.nextCursor ?? null,
            }
          : prev,
      );
    } catch (err) {
      setError({ path: p, err });
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [current]);

  const setItems = useCallback(
    (fn: (prev: WatchItem[] | null) => WatchItem[] | null) => {
      setState((prev) =>
        prev ? { ...prev, items: fn(prev.items) ?? [] } : prev,
      );
    },
    [],
  );

  return {
    items: current?.items ?? null,
    setItems,
    error: error && error.path === path ? error.err : null,
    loading,
    more,
    hasMore: Boolean(current?.cursor),
  };
}
