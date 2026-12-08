'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  api,
  ApiRequestError,
  getToken,
  type MeResult,
} from '../../../lib/api';

/** Загружает текущего пользователя; без входа отправляет на /login и возвращает обратно. */
export function useMe(returnTo: string) {
  const router = useRouter();
  const [me, setMe] = useState<MeResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const login = () =>
      router.replace(`/login?next=${encodeURIComponent(returnTo)}`);
    if (!getToken()) {
      login();
      return;
    }
    let cancelled = false;
    api<MeResult>('/me', { auth: true })
      .then((res) => !cancelled && setMe(res))
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiRequestError && err.code === 'unauthorized')
          login();
        else setError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [router, returnTo]);

  return { me, setMe, error };
}
