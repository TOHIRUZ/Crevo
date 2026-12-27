'use client';

import Link from 'next/link';
import {
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { refreshMessages } from '@crevo/shared';
import type {
  ConversationView,
  DirectMessageView,
  MessagesPage,
  SendMessageInput,
  WriteBlock,
} from '@crevo/shared';
import {
  api,
  ApiRequestError,
  creatorPath,
  errorText,
  formatSum,
} from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { AudioPlayer, FileRow } from '../../_post/PostContent';
import { Avatar } from '../../_site/Avatar';
import { ReportButton } from '../../_site/ReportButton';
import { VideoPlayer } from '../../_site/VideoPlayer';
import { dayLabel, gradientFor } from '../../_watch/format';
import { ChevronIcon, DotsIcon, LockIcon } from '../../_watch/icons';
import { messagesChanged } from '../../_watch/unread';
import { Composer } from '../Composer';
import s from '../messages.module.css';
import { filesText, timeText } from '../text';

const POLL_MS = 4000;

const BLOCK_TEXT: Record<WriteBlock, string> = {
  subscription_required:
    'Подписка закончилась. Переписка и купленные сообщения остаются, а писать можно с действующей подпиской.',
  messages_closed: 'Автор сейчас не принимает сообщения.',
  blocked_by_me: 'Вы заблокировали собеседника.',
  blocked: 'Собеседник ограничил переписку.',
  unavailable: 'Аккаунт собеседника недоступен.',
};

/** Добавить новые к старым без повторов; у уже показанных ссылки на файлы не меняем. */
function merge(prev: DirectMessageView[], next: DirectMessageView[]) {
  const have = new Set(prev.map((m) => m.id));
  return [...prev, ...next.filter((m) => !have.has(m.id))].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

export function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Chat key={id} id={id} />;
}

function Chat({ id }: { id: string }) {
  const t = useT();
  const [conv, setConv] = useState<ConversationView | null>(null);
  const [messages, setMessages] = useState<DirectMessageView[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOld, setLoadingOld] = useState(false);
  const [peerReadAt, setPeerReadAt] = useState<string | null>(null);
  const [writeBlock, setWriteBlock] = useState<WriteBlock | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  /** Высота списка до подгрузки старых: после неё возвращаем прокрутку на место. */
  const oldHeight = useRef<number | null>(null);
  const lastId = useRef<string | null>(null);
  const shown = useRef<DirectMessageView[]>([]);
  const readId = useRef<string | null>(null);

  const url = `/conversations/${id}`;

  useEffect(() => {
    shown.current = messages ?? [];
  }, [messages]);

  useEffect(() => {
    let cancelled = false;
    // Next.js сохраняет страницу при переходах. Вернулись, например, с оплаты:
    // последние сообщения берём заново, закрытое могло открыться.
    lastId.current = null;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (!document.hidden) {
        try {
          const after = lastId.current ? `?after=${lastId.current}` : '';
          const page = await api<MessagesPage>(`${url}/messages${after}`, {
            auth: true,
          });
          if (cancelled) return;
          const gone = new Set(page.deletedIds);
          const alive = (list: DirectMessageView[]) =>
            list.filter((m) => !gone.has(m.id));
          if (after)
            setMessages((prev) => alive(merge(prev ?? [], page.messages)));
          else {
            const next = refreshMessages(shown.current, page.messages);
            setMessages(alive(next.messages));
            if (next.reset) setHasMore(page.hasMore);
          }
          setPeerReadAt(page.peerReadAt);
          setWriteBlock(page.writeBlock);
          const last = page.messages.at(-1);
          if (last) lastId.current = last.id;
          if (last && !last.mine && readId.current !== last.id) {
            readId.current = last.id;
            await api(`${url}/read`, {
              auth: true,
              body: { messageId: last.id },
            });
            messagesChanged();
          }
        } catch (err) {
          if (cancelled) return;
          // Сообщение, от которого считали, удалили вместе с аккаунтом: начнём заново.
          if (err instanceof ApiRequestError && err.status === 404)
            lastId.current = null;
        }
      }
      if (!cancelled) timer = setTimeout(() => void poll(), POLL_MS);
    };
    void api<ConversationView>(url, { auth: true })
      .then((c) => {
        if (cancelled) return;
        setConv(c);
        void poll();
      })
      .catch((err: unknown) => !cancelled && setFailure(err));
    const wake = () => {
      if (document.hidden) return;
      clearTimeout(timer);
      lastId.current = null;
      void poll();
    };
    document.addEventListener('visibilitychange', wake);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [url]);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (oldHeight.current !== null) {
      el.scrollTop += el.scrollHeight - oldHeight.current;
      oldHeight.current = null;
    } else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  async function loadOld() {
    const first = messages?.[0];
    if (!first || loadingOld) return;
    setLoadingOld(true);
    try {
      const page = await api<MessagesPage>(
        `${url}/messages?before=${first.id}`,
        { auth: true },
      );
      oldHeight.current = list.current?.scrollHeight ?? null;
      setMessages((prev) => merge(prev ?? [], page.messages));
      setHasMore(page.hasMore);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoadingOld(false);
    }
  }

  const send = useCallback(
    async (input: SendMessageInput) => {
      const m = await api<DirectMessageView>(`${url}/messages`, {
        auth: true,
        body: input,
      });
      stick.current = true;
      setMessages((prev) => merge(prev ?? [], [m]));
      messagesChanged();
    },
    [url],
  );

  async function remove(m: DirectMessageView) {
    if (!window.confirm(t('Удалить сообщение у вас и у собеседника?'))) return;
    setError(null);
    try {
      await api(`${url}/messages/${m.id}`, { method: 'DELETE', auth: true });
      setMessages((prev) => prev?.filter((x) => x.id !== m.id) ?? null);
      messagesChanged();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function update(body: { blocked?: boolean; muted?: boolean }) {
    if (
      body.blocked &&
      !window.confirm(
        t('Заблокировать собеседника? Никто из вас не сможет писать другому.'),
      )
    )
      return;
    try {
      const c = await api<ConversationView>(url, {
        method: 'PATCH',
        auth: true,
        body,
      });
      setConv(c);
      setWriteBlock(c.writeBlock);
    } catch (err) {
      setError(errorText(err));
    }
  }

  if (failure)
    return (
      <div className={s.placeholder}>
        <p>{errorText(failure)}</p>
        <Link href="/messages">{t('Все сообщения')}</Link>
      </div>
    );
  if (!conv || !messages) return <p className={s.loading}>{t('Загрузка…')}</p>;

  const isCreator = conv.side === 'creator';
  const lastMine = messages.findLast((m) => m.mine);
  const name = <strong>{conv.peer.name}</strong>;
  return (
    <>
      <header className={s.chatHead}>
        <Link href="/messages" className={s.back} aria-label={t('К списку')}>
          <ChevronIcon dir="left" size={22} />
        </Link>
        <Avatar name={conv.peer.name} url={conv.peer.avatarUrl} size={40} />
        <span className={s.chatTitle}>
          {conv.peer.handle ? (
            <Link href={creatorPath(conv.peer.handle)}>{name}</Link>
          ) : (
            name
          )}
          <small>
            {isCreator
              ? conv.peer.tierTitle
                ? t('Тариф «{0}»', conv.peer.tierTitle)
                : t('Подписка закончилась')
              : conv.peer.handle && `@${conv.peer.handle}`}
          </small>
        </span>
        <details className={s.menu}>
          <summary aria-label={t('Действия')}>
            <DotsIcon size={22} />
          </summary>
          <div
            onClick={(e) =>
              e.currentTarget.parentElement?.removeAttribute('open')
            }
          >
            <button
              type="button"
              onClick={() => void update({ muted: !conv.muted })}
            >
              {conv.muted
                ? t('Включить уведомления')
                : t('Выключить уведомления')}
            </button>
            <button
              type="button"
              onClick={() => void update({ blocked: !conv.blockedByMe })}
            >
              {conv.blockedByMe ? t('Разблокировать') : t('Заблокировать')}
            </button>
          </div>
        </details>
      </header>

      <div
        ref={list}
        className={s.messages}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
        }}
      >
        {hasMore && (
          <button
            type="button"
            className={s.moreBtn}
            disabled={loadingOld}
            onClick={() => void loadOld()}
          >
            {loadingOld ? t('Загрузка…') : t('Показать более старые')}
          </button>
        )}
        {messages.length === 0 && (
          <p className={s.emptyChat}>
            {isCreator
              ? t('Напишите подписчику первым.')
              : t('Напишите автору: переписку видите только вы двое.')}
          </p>
        )}
        {messages.map((m, i) => {
          const day = dayLabel(m.createdAt);
          const newDay = i === 0 || dayLabel(messages[i - 1].createdAt) !== day;
          return (
            <div key={m.id} className={s.item}>
              {newDay && <div className={s.day}>{day}</div>}
              <Bubble
                m={m}
                isCreator={isCreator}
                onRemove={() => void remove(m)}
                onSize={() => {
                  const el = list.current;
                  if (el && stick.current) el.scrollTop = el.scrollHeight;
                }}
              />
              {m === lastMine && peerReadAt && peerReadAt >= m.createdAt && (
                <span className={s.seen}>{t('Прочитано')}</span>
              )}
            </div>
          );
        })}
      </div>

      {error && <p className={s.error}>{error}</p>}
      {writeBlock ? (
        <div className={s.blocked}>
          <p>{t(BLOCK_TEXT[writeBlock])}</p>
          {writeBlock === 'subscription_required' && conv.peer.handle && (
            <Link href={`${creatorPath(conv.peer.handle)}#tiers`}>
              {t('Продлить подписку')}
            </Link>
          )}
          {writeBlock === 'blocked_by_me' && (
            <button
              type="button"
              onClick={() => void update({ blocked: false })}
            >
              {t('Разблокировать')}
            </button>
          )}
        </div>
      ) : (
        <Composer rich={isCreator} onSend={send} />
      )}
    </>
  );
}

function Bubble({
  m,
  isCreator,
  onRemove,
  onSize,
}: {
  m: DirectMessageView;
  isCreator: boolean;
  onRemove: () => void;
  /** Фото загрузилось: высота изменилась. */
  onSize: () => void;
}) {
  const t = useT();
  const photos = m.media.filter((x) => x.kind === 'image' && x.url);
  return (
    <div className={m.mine ? s.mine : s.theirs}>
      <div className={s.bubble}>
        {m.locked ? (
          <div className={s.locked} style={{ background: gradientFor(m.id) }}>
            <LockIcon size={26} />
            <strong>{m.teaser || t('Закрытое сообщение')}</strong>
            <span>{filesText(m.mediaCount) || t('Текст')}</span>
            <Link href={`/buy/message/${m.id}`}>
              {t('Открыть за {0}', formatSum(m.priceTiyin ?? 0))}
            </Link>
          </div>
        ) : (
          <>
            {m.priceTiyin !== null && (
              <div className={s.priceTag}>
                <LockIcon size={14} />
                <span>
                  {isCreator
                    ? m.purchased
                      ? t('{0} · куплено', formatSum(m.priceTiyin))
                      : t('{0} · ещё не куплено', formatSum(m.priceTiyin))
                    : t('Куплено')}
                  {m.teaser && ` · ${m.teaser}`}
                </span>
              </div>
            )}
            {photos.length > 0 && (
              <div className={photos.length > 1 ? s.photos : s.photo}>
                {photos.map((p) => (
                  <a key={p.id} href={p.url!} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url!} alt={p.fileName} onLoad={onSize} />
                  </a>
                ))}
              </div>
            )}
            {m.media.map((x) =>
              x.kind === 'video' ? (
                <VideoPlayer key={x.id} media={x} className={s.video} />
              ) : x.kind === 'audio' ? (
                <AudioPlayer key={x.id} media={x} />
              ) : x.kind === 'file' ? (
                <FileRow key={x.id} media={x} />
              ) : null,
            )}
            {m.text && <p className={s.text}>{m.text}</p>}
          </>
        )}
        <div className={s.meta}>
          {m.broadcast && <span>{t('рассылка')}</span>}
          <time dateTime={m.createdAt}>{timeText(m.createdAt)}</time>
          {m.mine ? (
            !m.purchased && (
              <button type="button" onClick={onRemove}>
                {t('Удалить')}
              </button>
            )
          ) : (
            <ReportButton target={{ messageId: m.id }} className={s.metaBtn} />
          )}
        </div>
      </div>
    </div>
  );
}
