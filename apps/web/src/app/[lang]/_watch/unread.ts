'use client';

import { useEffect, useState } from 'react';
import type { UnreadConversations } from '@crevo/shared';
import { api } from '../../../lib/api';

const EVENT = 'crevo:messages';
const EVERY_MS = 30_000;

/** Переписка изменилась (прочитали, написали): обновить счётчик и список. */
export const messagesChanged = () => window.dispatchEvent(new Event(EVENT));

/** Обновлять раз в ms, пока вкладка видна, и сразу после messagesChanged(). */
export function useMessagesRefresh(
  enabled: boolean,
  ms: number,
  refresh: () => void,
) {
  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      if (!document.hidden) refresh();
    };
    run();
    const timer = setInterval(run, ms);
    window.addEventListener(EVENT, run);
    document.addEventListener('visibilitychange', run);
    return () => {
      clearInterval(timer);
      window.removeEventListener(EVENT, run);
      document.removeEventListener('visibilitychange', run);
    };
  }, [enabled, ms, refresh]);
}

/** Сколько переписок с непрочитанным: для значка в меню. */
export function useUnreadMessages(signedIn: boolean) {
  const [count, setCount] = useState(0);
  const [refresh] = useState(
    () => () =>
      void api<UnreadConversations>('/conversations/unread', { auth: true })
        .then((u) => setCount(u.fan + u.creator))
        .catch(() => undefined),
  );
  useMessagesRefresh(signedIn, EVERY_MS, refresh);
  return signedIn ? count : 0;
}
