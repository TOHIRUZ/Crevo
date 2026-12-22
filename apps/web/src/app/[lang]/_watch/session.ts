'use client';

import { accessUntil } from '@crevo/shared';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  api,
  getToken,
  type MeResult,
  type MySubscription,
} from '../../../lib/api';

/**
 * Кто смотрит: вход, профиль и действующие подписки (для бокового меню).
 * Загружается один раз на вкладку и переживает переходы между страницами.
 */
export type Session = {
  me: MeResult;
  subs: MySubscription[];
  newCount: number;
};

let cache: { token: string; promise: Promise<Session> } | null = null;

export const entitled = (sub: MySubscription) =>
  (accessUntil(sub) ?? 0) > new Date();

function load(token: string) {
  if (cache?.token !== token) {
    const promise = Promise.all([
      api<MeResult>('/me', { auth: true }),
      api<MySubscription[]>('/me/subscriptions', { auth: true }),
      api<{ items: unknown[] }>('/me/new?limit=60', { auth: true }).catch(
        () => ({ items: [] }),
      ),
    ]).then(([me, subs, fresh]) => ({
      me,
      subs: subs.filter(entitled),
      newCount: fresh.items.length,
    }));
    // Ошибку не кешируем: следующая страница попробует снова.
    promise.catch(() => {
      if (cache?.promise === promise) cache = null;
    });
    cache = { token, promise };
  }
  return cache.promise;
}

/** Сбросить после выхода или подписки. */
export function resetSession() {
  cache = null;
}

const noSubscribe = () => () => {};

/** true/false в браузере; null на сервере, пока вход неизвестен. */
export function useSignedIn() {
  return useSyncExternalStore(
    noSubscribe,
    () => Boolean(getToken()),
    () => null,
  );
}

export function useSession() {
  const signedIn = useSignedIn();
  const [session, setSession] = useState<Session | null>(null);
  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    load(token)
      .then((s) => !cancelled && setSession(s))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  return { signedIn, session };
}
