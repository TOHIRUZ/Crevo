'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  ConversationPage,
  ConversationSide,
  ConversationView,
  SubscriberRow,
  UnreadConversations,
} from '@crevo/shared';
import { api, errorText } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import { Avatar } from '../_site/Avatar';
import { MessageIcon, PlusIcon } from '../_watch/icons';
import { Empty } from '../_watch/Lists';
import { useSession } from '../_watch/session';
import { SignInPrompt } from '../_watch/SignInPrompt';
import { useMessagesRefresh } from '../_watch/unread';
import s from './messages.module.css';
import { listTime, previewText } from './text';

const LIST_EVERY_MS = 15_000;

/** Две колонки: список переписок и открытая переписка. На телефоне видно что-то одно. */
export function MessagesFrame({ children }: { children: ReactNode }) {
  const t = useT();
  const { signedIn, session } = useSession();
  const pathname = usePathname();
  const openId = pathname.split('/messages/')[1] ?? null;

  if (signedIn === false)
    return (
      <SignInPrompt
        icon={<MessageIcon size={40} />}
        title={t('Личные сообщения')}
        text={t('Войдите, чтобы переписываться с авторами.')}
      />
    );
  if (!session) return <p className={s.loading}>{t('Загрузка…')}</p>;
  return (
    <div className={`${s.frame} ${openId ? s.chatOpen : ''}`}>
      <ConversationList
        openId={openId}
        isCreator={Boolean(session.me.creatorProfile)}
      />
      <section className={s.pane}>{children}</section>
    </div>
  );
}

export function ChatPlaceholder() {
  const t = useT();
  return (
    <div className={s.placeholder}>
      <MessageIcon size={44} />
      <p>{t('Выберите переписку слева.')}</p>
    </div>
  );
}

function ConversationList({
  openId,
  isCreator,
}: {
  openId: string | null;
  isCreator: boolean;
}) {
  const t = useT();
  const params = useSearchParams();
  // Автор чаще пишет подписчикам: эта вкладка у него первая.
  const [side, setSide] = useState<ConversationSide>(
    isCreator && params.get('as') !== 'fan' ? 'creator' : 'fan',
  );
  const [picking, setPicking] = useState(false);
  const [unread, setUnread] = useState<UnreadConversations | null>(null);

  const refreshUnread = useCallback(() => {
    void api<UnreadConversations>('/conversations/unread', { auth: true })
      .then(setUnread)
      .catch(() => undefined);
  }, []);
  useMessagesRefresh(isCreator, LIST_EVERY_MS, refreshUnread);

  const tab = (value: ConversationSide, label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={side === value}
      className={side === value ? s.tabOn : s.tab}
      onClick={() => setSide(value)}
    >
      {label}
      {unread && unread[value] > 0 ? <i>{unread[value]}</i> : null}
    </button>
  );

  return (
    <aside className={s.list} aria-label={t('Переписки')}>
      <header className={s.listHead}>
        <h1>{t('Сообщения')}</h1>
        {isCreator && (
          <button
            type="button"
            className={s.newBtn}
            onClick={() => setPicking(true)}
            aria-label={t('Написать подписчику')}
            title={t('Написать подписчику')}
          >
            <PlusIcon size={20} />
          </button>
        )}
      </header>
      {isCreator && (
        <div className={s.tabs} role="tablist">
          {tab('creator', t('Подписчики'))}
          {tab('fan', t('Мои авторы'))}
        </div>
      )}
      {isCreator && side === 'creator' && (
        <Link href="/studio/messages" className={s.broadcastLink}>
          {t('Рассылка всем подписчикам →')}
        </Link>
      )}
      <Rows key={side} side={side} openId={openId} />
      {picking && <SubscriberPicker onClose={() => setPicking(false)} />}
    </aside>
  );
}

function Rows({
  side,
  openId,
}: {
  side: ConversationSide;
  openId: string | null;
}) {
  const t = useT();
  const [items, setItems] = useState<ConversationView[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Подгрузили старые страницы: обновление первой их не сбрасывает.
  const paged = useRef(false);

  const refresh = useCallback(() => {
    void api<ConversationPage>(`/conversations?as=${side}`, { auth: true })
      .then((page) => {
        setError(null);
        setItems((prev) => {
          if (!prev || !paged.current) return page.items;
          const fresh = new Set(page.items.map((c) => c.id));
          return [...page.items, ...prev.filter((c) => !fresh.has(c.id))];
        });
        if (!paged.current) setCursor(page.nextCursor);
      })
      .catch((err: unknown) => setError(errorText(err)));
  }, [side]);
  useMessagesRefresh(true, LIST_EVERY_MS, refresh);

  async function loadMore() {
    if (!cursor) return;
    setMore(true);
    try {
      const page = await api<ConversationPage>(
        `/conversations?as=${side}&cursor=${encodeURIComponent(cursor)}`,
        { auth: true },
      );
      paged.current = true;
      setItems((prev) => {
        const have = new Set(prev?.map((c) => c.id));
        return [...(prev ?? []), ...page.items.filter((c) => !have.has(c.id))];
      });
      setCursor(page.nextCursor);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setMore(false);
    }
  }

  if (!items) return <p className={s.listNote}>{error ?? t('Загрузка…')}</p>;
  if (items.length === 0)
    return (
      <Empty
        icon={<MessageIcon size={34} />}
        title={t('Пока нет сообщений')}
        action={
          side === 'fan'
            ? { href: '/feed', label: t('Мои подписки') }
            : undefined
        }
      >
        {side === 'fan'
          ? t('Написать автору можно с его страницы, пока действует подписка.')
          : t('Здесь появятся сообщения подписчиков. Можно написать первым.')}
      </Empty>
    );
  return (
    <div className={s.rows}>
      {items.map((c) => (
        <Link
          key={c.id}
          href={`/messages/${c.id}`}
          className={`${s.row} ${c.id === openId ? s.rowOn : ''}`}
          aria-current={c.id === openId ? 'page' : undefined}
        >
          <Avatar name={c.peer.name} url={c.peer.avatarUrl} size={46} />
          <span className={s.rowMain}>
            <span className={s.rowTop}>
              <strong>{c.peer.name}</strong>
              {c.last && <time>{listTime(c.last.createdAt)}</time>}
            </span>
            <span className={s.rowBottom}>
              <span className={c.unread ? s.previewNew : s.preview}>
                {previewText(c.last)}
              </span>
              {c.unread > 0 && <i>{c.unread > 99 ? '99+' : c.unread}</i>}
            </span>
          </span>
        </Link>
      ))}
      {cursor && (
        <button
          type="button"
          className={s.moreBtn}
          disabled={more}
          onClick={() => void loadMore()}
        >
          {more ? t('Загрузка…') : t('Показать ещё')}
        </button>
      )}
    </div>
  );
}

/** Автор пишет первым: выбор действующего подписчика. */
function SubscriberPicker({ onClose }: { onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<SubscriberRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(
      () =>
        void api<{ items: SubscriberRow[] }>(
          `/creators/me/subscribers?q=${encodeURIComponent(q)}`,
          { auth: true },
        )
          .then((r) => !cancelled && setRows(r.items))
          .catch((err: unknown) => !cancelled && setError(errorText(err))),
      q ? 250 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);

  async function pick(userId: string) {
    try {
      const c = await api<ConversationView>('/conversations', {
        auth: true,
        body: { userId },
      });
      onClose();
      router.push(`/messages/${c.id}`);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <dialog
      ref={dialog}
      className={s.dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
    >
      <div className={s.dialogBody}>
        <h2>{t('Кому написать')}</h2>
        <input
          className={s.searchInput}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('Имя подписчика')}
          aria-label={t('Имя подписчика')}
        />
        {error && <p className={s.error}>{error}</p>}
        <div className={s.picker}>
          {rows?.map((r) => (
            <button
              key={r.userId}
              type="button"
              onClick={() => void pick(r.userId)}
            >
              <Avatar name={r.name} url={r.avatarUrl} size={38} />
              <span>
                <strong>{r.name}</strong>
                <small>{r.tierTitle}</small>
              </span>
            </button>
          ))}
          {rows?.length === 0 && (
            <p className={s.listNote}>
              {q ? t('Никого не нашли.') : t('Подписчиков пока нет.')}
            </p>
          )}
        </div>
      </div>
    </dialog>
  );
}
