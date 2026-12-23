'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { StudioMode } from '@crevo/shared';
import { api, type CreatorProfile } from '../../../lib/api';
import { resetSession, useSession } from '../_watch/session';

/** Что публикует автор. Порядок такой же, как на экране выбора. */
export const modeLabels: Record<StudioMode, { title: string; hint: string }> = {
  content: {
    title: 'Контент по подписке',
    hint: 'Видео, фото, подкасты, тексты и прямые эфиры',
  },
  courses: {
    title: 'Онлайн-курсы',
    hint: 'Модули и уроки, тесты, домашние задания',
  },
  both: { title: 'И то и другое', hint: 'В кабинете будут все разделы' },
};

/** Показывать ли разделы контента или курсов. Пока автор не выбрал (null), видно всё. */
export function shows(
  mode: StudioMode | null | undefined,
  part: 'content' | 'courses',
) {
  if (mode === undefined) return false;
  return mode === null || mode === 'both' || mode === part;
}

// Режим помним между страницами кабинета, чтобы меню не мигало при каждом переходе.
let current: StudioMode | null | undefined;
const listeners = new Set<() => void>();

function remember(mode: StudioMode | null) {
  if (current === mode) return;
  current = mode;
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Режим кабинета текущего автора; undefined, пока не загружен. */
export function useStudioMode() {
  const { session } = useSession();
  useEffect(() => {
    if (session) remember(session.me.creatorProfile?.studioMode ?? null);
  }, [session]);
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => undefined,
  );
}

/** Сохранить выбор и сразу перестроить меню. */
export async function saveStudioMode(mode: StudioMode) {
  await api<CreatorProfile>('/creators/me', {
    method: 'PATCH',
    body: { studioMode: mode },
    auth: true,
  });
  resetSession();
  remember(mode);
}
