'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, errorText } from '../../../../lib/api';

export type Paged<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pages: number;
};

/**
 * Список админки с фильтрами в адресе запроса: /admin/users?q=...&status=...&page=2.
 * Поиск применяется с задержкой, смена фильтра сбрасывает страницу на первую.
 */
export function useList<T, R extends Paged<T> = Paged<T>>(
  path: string,
  initial: Record<string, string> = {},
) {
  const [filters, setFilters] = useState<Record<string, string>>(initial);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<R | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const query = new URLSearchParams(
    Object.entries({ ...filters, page: String(page) }).filter(([, v]) => v),
  ).toString();

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      api<R>(`${path}?${query}`, { auth: true })
        .then((d) => {
          if (cancelled) return;
          setData(d);
          setError(null);
        })
        .catch((err: unknown) => !cancelled && setError(errorText(err)));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [path, query, version]);

  const set = useCallback((key: string, value: string) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  }, []);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return { data, error, filters, set, page, setPage, reload, setError };
}

/** Выполнить действие админа и перезагрузить список; ошибку показать над таблицей. */
export async function act(
  fn: () => Promise<unknown>,
  done: () => void,
  fail: (msg: string) => void,
) {
  try {
    await fn();
    done();
  } catch (err) {
    fail(errorText(err));
  }
}
