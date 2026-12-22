import type { ConversationView, UnreadConversations } from '@crevo/shared';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { api } from './api';
import { dateText, mediaSummary } from './format';
import { fmtDate, t } from './i18n';

const EVERY_MS = 30_000;
const listeners = new Set<() => void>();

/** Переписка изменилась (прочитали, написали): обновить счётчик и список. */
export const messagesChanged = () => listeners.forEach((run) => run());

/** Обновлять раз в ms, пока приложение на экране, и сразу после messagesChanged(). */
export function useMessagesRefresh(ms: number, refresh: () => void) {
  useEffect(() => {
    const run = () => {
      if (AppState.currentState !== 'background') refresh();
    };
    run();
    const timer = setInterval(run, ms);
    listeners.add(run);
    const sub = AppState.addEventListener('change', run);
    return () => {
      clearInterval(timer);
      listeners.delete(run);
      sub.remove();
    };
  }, [ms, refresh]);
}

/** Сколько переписок с непрочитанным: значок на вкладке. */
export function useUnreadMessages() {
  const [count, setCount] = useState(0);
  useMessagesRefresh(
    EVERY_MS,
    useCallback(() => {
      api<UnreadConversations>('/conversations/unread')
        .then((u) => setCount(u.fan + u.creator))
        .catch(() => undefined);
    }, []),
  );
  return count;
}

export const filesText = (
  c: NonNullable<ConversationView['last']>['mediaCount'],
) => mediaSummary({ ...c, embed: 0, link: 0 });

export const timeText = (iso: string) =>
  fmtDate(new Date(iso), { hour: '2-digit', minute: '2-digit' });

const isToday = (iso: string) =>
  new Date(iso).toDateString() === new Date().toDateString();

/** «Сегодня» или дата: подпись дня в переписке. */
export const dayText = (iso: string) =>
  isToday(iso) ? t('Сегодня') : dateText(iso);

/** Время в списке: сегодня часы, иначе день. */
export const listTime = (iso: string) =>
  isToday(iso) ? timeText(iso) : dateText(iso);

/** Последнее сообщение одной строкой. */
export function previewText(last: ConversationView['last']) {
  if (!last) return '';
  const body =
    last.text ||
    (last.locked ? t('Закрытое сообщение') : filesText(last.mediaCount));
  return `${last.locked ? '🔒 ' : ''}${last.mine ? `${t('Вы')}: ` : ''}${body}`;
}
