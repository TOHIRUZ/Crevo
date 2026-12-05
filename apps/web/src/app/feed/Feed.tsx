'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { PostView } from '@crevo/shared';
import { api, creatorPath, errorText, type CreatorRef, type MySubscription } from '../../lib/api';
import f from '../_auth/form.module.css';
import { useMe } from '../_auth/useMe';
import { Avatar } from '../_site/Avatar';
import { PostCard } from '../_site/PostCard';
import p from '../_site/post.module.css';
import s from './feed.module.css';

type FeedItem = PostView & { creator: CreatorRef };
type Page = { items: FeedItem[]; nextCursor: string | null };

const entitled = (sub: MySubscription) => sub.status !== 'expired' && new Date(sub.currentPeriodEnd) > new Date();

/** Лента подписчика: новые посты всех авторов, на которых он подписан. */
export function Feed() {
  const { me, error: meError } = useMe('/feed');
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [subs, setSubs] = useState<MySubscription[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    Promise.all([api<Page>('/me/feed', { auth: true }), api<MySubscription[]>('/me/subscriptions', { auth: true })])
      .then(([page, mine]) => {
        if (cancelled) return;
        setItems(page.items);
        setCursor(page.nextCursor);
        setSubs(mine.filter(entitled));
      })
      .catch((err: unknown) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, [me]);

  async function more() {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const page = await api<Page>(`/me/feed?cursor=${encodeURIComponent(cursor)}`, { auth: true });
      setItems((prev) => [...(prev ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(err);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <main className={s.main}>
      <div className={s.head}>
        <h1 className={f.title}>Лента</h1>
        <Link href="/account">Мои подписки и оплата</Link>
      </div>

      {meError || error ? (
        <div className={f.error}>{errorText(meError ?? error)}</div>
      ) : items === null ? (
        <p className={f.muted}>Загрузка…</p>
      ) : (
        <>
          {subs.length > 0 && (
            <div className={s.subs}>
              {subs.map((sub) => (
                <Link key={sub.id} href={creatorPath(sub.creator.handle)} className={s.subItem}>
                  <Avatar name={sub.creator.displayName} url={sub.creator.avatarUrl} size={56} />
                  <span>{sub.creator.displayName}</span>
                </Link>
              ))}
            </div>
          )}
          {items.length === 0 ? (
            <div className={s.empty}>
              <strong>{subs.length ? 'У ваших авторов пока нет публикаций' : 'Здесь появятся посты ваших авторов'}</strong>
              <span>
                {subs.length
                  ? 'Как только они что-то опубликуют, пост появится здесь.'
                  : 'Подпишитесь на автора на его странице crevo.uz/@имя, и его новые посты будут приходить сюда.'}
              </span>
              <Link href="/" className={f.linkBtn} style={{ padding: '0 24px' }}>
                На главную
              </Link>
            </div>
          ) : (
            <div className={p.list}>
              {items.map((item) => (
                <PostCard key={item.id} post={item} handle={item.creator.handle} creator={item.creator} />
              ))}
            </div>
          )}
          {cursor && (
            <button type="button" className={s.more} onClick={() => void more()} disabled={loadingMore}>
              {loadingMore ? 'Загрузка…' : 'Показать ещё'}
            </button>
          )}
        </>
      )}
    </main>
  );
}
