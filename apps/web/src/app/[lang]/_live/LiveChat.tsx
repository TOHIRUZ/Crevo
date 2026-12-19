'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  MAX_LIVE_CHAT_MESSAGE,
  type LiveChatMessage,
  type LiveChatPage,
  type LiveStatus,
} from '@crevo/shared';
import { api, errorText, getToken } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import { Avatar } from '../_site/Avatar';
import s from './live.module.css';

const POLL_MS = 3000;
const MAX_KEPT = 300;

/**
 * Чат эфира: новые сообщения раз в 3 секунды (после последнего полученного).
 * Удалить можно своё сообщение; автор эфира (moderator) удаляет любые.
 */
export function LiveChat({
  liveId,
  status,
  myUserId,
  moderator,
  onViewers,
}: {
  liveId: string;
  status: LiveStatus;
  myUserId: string | null;
  moderator?: boolean;
  onViewers?: (n: number) => void;
}) {
  const t = useT();
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const lastId = useRef<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const onViewersRef = useRef(onViewers);
  useEffect(() => {
    onViewersRef.current = onViewers;
  });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const q = lastId.current
          ? `?after=${encodeURIComponent(lastId.current)}`
          : '';
        const page = await api<LiveChatPage>(`/live/${liveId}/chat${q}`, {
          auth: Boolean(getToken()),
        });
        if (cancelled) return;
        if (page.messages.length)
          lastId.current = page.messages[page.messages.length - 1].id;
        setMessages((prev) => {
          const gone = new Set(page.deletedIds);
          const merged = [...prev, ...page.messages].filter(
            (m, i, all) =>
              !gone.has(m.id) && all.findIndex((x) => x.id === m.id) === i,
          );
          return merged.slice(-MAX_KEPT);
        });
        onViewersRef.current?.(page.viewers);
      } catch {
        // Сеть пропала: попробуем в следующий раз.
      }
      if (!cancelled) timer = setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [liveId]);

  // Прокрутка вниз к новым сообщениям, если зритель не листает историю.
  useEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      const m = await api<LiveChatMessage>(`/live/${liveId}/chat`, {
        method: 'POST',
        auth: true,
        body: { body },
      });
      setText('');
      stick.current = true;
      setMessages((prev) =>
        prev.some((x) => x.id === m.id) ? prev : [...prev, m],
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSending(false);
    }
  }

  async function remove(id: string) {
    try {
      await api(`/live/${liveId}/chat/${id}`, { method: 'DELETE', auth: true });
      setMessages((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section className={s.chat} aria-label={t('Чат эфира')}>
      <header className={s.chatHead}>{t('Чат эфира')}</header>
      <div
        ref={list}
        className={s.chatList}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {messages.length === 0 ? (
          <p className={s.chatEmpty}>
            {status === 'live'
              ? t('Напишите первым, автор видит чат во время эфира.')
              : t('Сообщений нет.')}
          </p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={s.msg}>
              <Avatar name={m.name} url={m.avatarUrl} size={26} />
              <div className={s.msgBody}>
                <span className={m.isAuthor ? s.msgAuthor : s.msgName}>
                  {m.name}
                </span>{' '}
                {m.body}
              </div>
              {(moderator || m.userId === myUserId) && (
                <button
                  type="button"
                  className={s.msgDelete}
                  onClick={() => void remove(m.id)}
                  aria-label={t('Удалить сообщение')}
                  title={t('Удалить сообщение')}
                >
                  ×
                </button>
              )}
            </div>
          ))
        )}
      </div>
      {status !== 'live' ? (
        <p className={s.chatNote}>
          {status === 'ended'
            ? t('Эфир закончился, чат закрыт.')
            : t('Чат откроется, когда начнётся эфир.')}
        </p>
      ) : myUserId ? (
        <form className={s.chatForm} onSubmit={(e) => void send(e)}>
          <input
            className={s.chatInput}
            value={text}
            maxLength={MAX_LIVE_CHAT_MESSAGE}
            placeholder={t('Сообщение')}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="submit"
            className={s.chatSend}
            disabled={!text.trim() || sending}
          >
            {t('Отправить')}
          </button>
        </form>
      ) : (
        <p className={s.chatNote}>
          <Link href={`/login?next=${encodeURIComponent(`/live/${liveId}`)}`}>
            {t('Войдите')}
          </Link>
          {t(', чтобы писать в чат.')}
        </p>
      )}
      {error && <p className={s.chatError}>{error}</p>}
    </section>
  );
}
