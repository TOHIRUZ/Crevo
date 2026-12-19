import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveView } from '@crevo/shared';
import { api } from './api';
import { fmtDate, t } from './i18n';

export type LiveLists = { live: LiveView[]; upcoming: LiveView[] };

/** Идущие эфиры и анонсы (все авторы или один). Обновляется раз в минуту и по refreshKey. */
export function useLiveLists(creator?: string, refreshKey?: unknown) {
  const [lists, setLists] = useState<LiveLists | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api<LiveLists>(
        `/live${creator ? `?creator=${encodeURIComponent(creator)}` : ''}`,
      )
        .then((r) => !cancelled && setLists(r))
        .catch(() => undefined);
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [creator, refreshKey]);
  return lists;
}

/**
 * Эфир на экране просмотра: обновляется раз в 30 секунд (начался, закончился, сменился доступ).
 * Ссылку на поток меняем, только когда она скоро истечёт: иначе плеер перезапускался бы.
 * Пока эфир идёт и доступ есть, раз в 20 секунд отмечаемся для счётчика зрителей.
 */
export function useLive(id: string) {
  const [live, setLive] = useState<LiveView | null>(null);
  const [error, setError] = useState<unknown>(null);
  const current = useRef<LiveView | null>(null);

  const reload = useCallback(async () => {
    try {
      const next = await api<LiveView>(`/live/${id}`);
      const prev = current.current;
      if (
        prev?.playback &&
        next.playback &&
        new Date(prev.playback.expiresAt).getTime() - Date.now() > 10 * 60_000
      ) {
        next.playback = prev.playback;
      }
      current.current = next;
      setLive(next);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    void reload();
    const timer = setInterval(() => void reload(), 30_000);
    return () => clearInterval(timer);
  }, [reload]);

  const watching = live?.status === 'live' && !live.locked;
  useEffect(() => {
    if (!watching) return;
    const beat = () =>
      api(`/live/${id}/heartbeat`, { method: 'POST' }).catch(() => undefined);
    void beat();
    const timer = setInterval(() => void beat(), 20_000);
    return () => clearInterval(timer);
  }, [watching, id]);

  return { live, error, reload };
}

const date = (iso: string) =>
  fmtDate(new Date(iso), {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });

export function liveWhen(
  live: Pick<LiveView, 'status' | 'scheduledAt' | 'startedAt' | 'endedAt'>,
) {
  if (live.status === 'live')
    return live.startedAt
      ? t('В эфире с {0}', date(live.startedAt))
      : t('В эфире');
  if (live.status === 'ended')
    return live.endedAt
      ? t('Эфир был {0}', date(live.endedAt))
      : t('Эфир закончился');
  return live.scheduledAt
    ? t('Начало {0}', date(live.scheduledAt))
    : t('Скоро начнётся');
}

export function viewersText(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  const word =
    m10 === 1 && m100 !== 11
      ? t('зритель')
      : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)
        ? t('зрителя')
        : t('зрителей');
  return t('{0} {1}', n, word);
}
