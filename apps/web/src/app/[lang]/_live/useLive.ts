'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveView } from '@crevo/shared';
import { api, getToken } from '../../../lib/api';

/** Как часто обновлять эфир: статус, счётчик и подписанную ссылку. */
const REFRESH_MS = 30_000;
/** Отметка «я смотрю» для счётчика зрителей. */
const HEARTBEAT_MS = 20_000;

/**
 * Эфир со страницы зрителя: перезапрашивается раз в полминуты (начался, закончился,
 * автор сменил доступ). Ссылку на поток меняем, только если она скоро истечёт, иначе плеер
 * перезагружался бы каждые полминуты.
 */
export function useLive(id: string) {
  const [live, setLive] = useState<LiveView | null>(null);
  const [error, setError] = useState<unknown>(null);
  const current = useRef<LiveView | null>(null);

  const reload = useCallback(async () => {
    try {
      const next = await api<LiveView>(`/live/${id}`, {
        auth: Boolean(getToken()),
      });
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
    // Первая загрузка и обновления по таймеру: setState вызывается после ответа сети.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    const timer = setInterval(() => void reload(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  const watching = live?.status === 'live' && !live.locked && getToken();
  useEffect(() => {
    if (!watching) return;
    const beat = () =>
      api<{ viewers: number }>(`/live/${id}/heartbeat`, {
        method: 'POST',
        auth: true,
      }).catch(() => undefined);
    void beat();
    const timer = setInterval(() => void beat(), HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [watching, id]);

  return { live, error, reload };
}
