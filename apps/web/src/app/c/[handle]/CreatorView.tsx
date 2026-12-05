'use client';

import Link from 'next/link';
import { use, useCallback, useEffect, useState, type ReactNode } from 'react';
import type { PostView } from '@crevo/shared';
import { api, ApiRequestError, errorText, formatSum, type CreatorPage, type CreatorTier } from '../../../lib/api';
import f from '../../_auth/form.module.css';
import { Avatar } from '../../_site/Avatar';
import { PostCard } from '../../_site/PostCard';
import p from '../../_site/post.module.css';
import s from './creator.module.css';

type Page = { items: PostView[]; nextCursor: string | null };

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

export function CreatorView({ params }: { params: Promise<{ handle: string }> }) {
  // Сегмент может прийти как есть или в URL-кодировке; @ в начале убираем на всякий случай.
  const handle = decodeURIComponent(use(params).handle).replace(/^@/, '').toLowerCase();
  const [creator, setCreator] = useState<CreatorPage | null>(null);
  const [posts, setPosts] = useState<PostView[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchPosts = useCallback(
    (after: string | null) =>
      api<Page>(`/creators/${encodeURIComponent(handle)}/posts${after ? `?cursor=${encodeURIComponent(after)}` : ''}`, { auth: true }),
    [handle],
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<CreatorPage>(`/creators/${encodeURIComponent(handle)}`, { auth: true }), fetchPosts(null)])
      .then(([c, page]) => {
        if (cancelled) return;
        setCreator(c);
        setPosts(page.items);
        setCursor(page.nextCursor);
        document.title = `${c.displayName} (@${c.handle}) · Crevo`;
        // Якорь #tiers из закрытого поста в ленте: прокручиваем к тарифам после загрузки.
        if (window.location.hash === '#tiers') {
          requestAnimationFrame(() => document.getElementById('tiers')?.scrollIntoView());
        }
      })
      .catch((err: unknown) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, [handle, fetchPosts]);

  async function more() {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchPosts(cursor);
      setPosts((prev) => [...(prev ?? []), ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(err);
    } finally {
      setLoadingMore(false);
    }
  }

  if (error instanceof ApiRequestError && error.status === 404) {
    return (
      <div className={s.notFound}>
        <h1 className={f.title}>Автор не найден</h1>
        <p className={f.muted}>Страницы crevo.uz/@{handle} нет. Проверьте адрес.</p>
        <Link href="/" className={f.linkBtn}>
          На главную
        </Link>
      </div>
    );
  }
  if (error) {
    return (
      <div className={s.wrap} style={{ paddingTop: 32 }}>
        <div className={f.error}>{errorText(error)}</div>
      </div>
    );
  }
  if (!creator || !posts) return <p className={f.muted} style={{ padding: 32, textAlign: 'center' }}>Загрузка…</p>;

  const mine = creator.viewer?.subscription ?? null;
  const isOwner = creator.viewer?.isOwner ?? false;

  return (
    <>
      <div className={s.cover} style={creator.coverUrl ? { backgroundImage: `url(${creator.coverUrl})` } : undefined} />
      <div className={s.wrap}>
        <div className={s.head}>
          <span className={s.avatarRing}>
            <Avatar name={creator.displayName} url={creator.avatarUrl} size={112} />
          </span>
          <div style={{ paddingBottom: 6 }}>
            <h1 className={s.name}>{creator.displayName}</h1>
            <div className={s.sub}>
              <span>@{creator.handle}</span>
              <span>
                {creator.subscriberCount} {plural(creator.subscriberCount, 'подписчик', 'подписчика', 'подписчиков')}
              </span>
            </div>
          </div>
        </div>
        {creator.bio && <p className={s.bio}>{creator.bio}</p>}
        {isOwner && (
          <div className={s.owner}>
            Так вашу страницу видят зрители. Посты и тарифы меняются в <Link href="/studio">кабинете автора</Link>.
          </div>
        )}

        <div className={s.layout}>
          <aside id="tiers" className={s.tiers}>
            <h2 className={s.sectionTitle} style={{ marginBottom: 0 }}>
              Подписка
            </h2>
            {creator.tiers.length === 0 && <div className={s.empty}>Автор ещё не открыл подписку.</div>}
            {creator.tiers.map((t) => (
              <TierCard key={t.id} tier={t} mine={mine} isOwner={isOwner} />
            ))}
            {creator.tiers.length > 0 && !isOwner && (
              <p className={s.note}>Оплата картой UzCard или Humo через Payme или Click. Списание раз в месяц, отменить можно в любой момент в кабинете.</p>
            )}
          </aside>

          <section className={s.posts}>
            <h2 className={s.sectionTitle}>Публикации</h2>
            {posts.length === 0 ? (
              <div className={s.empty}>Здесь пока нет публикаций.</div>
            ) : (
              <div className={p.list}>
                {posts.map((post) => (
                  <PostCard key={post.id} post={post} handle={creator.handle} />
                ))}
              </div>
            )}
            {cursor && (
              <button type="button" className={s.more} onClick={() => void more()} disabled={loadingMore}>
                {loadingMore ? 'Загрузка…' : 'Показать ещё'}
              </button>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

type TierProps = {
  tier: CreatorTier;
  mine: NonNullable<CreatorPage['viewer']>['subscription'];
  isOwner: boolean;
};

/** Карточка тарифа с кнопкой: подписаться, повысить или отметка «ваш тариф». */
function TierCard({ tier, mine, isOwner }: TierProps) {
  const isMine = mine?.tier.id === tier.id;
  const until = mine ? new Date(mine.currentPeriodEnd).toLocaleDateString('ru-RU') : '';
  let action: ReactNode = null;
  if (isOwner) action = null;
  else if (isMine) {
    action =
      mine.status === 'canceled' ? (
        <>
          <span className={s.tierState}>Подписка отменена, доступ до {until}</span>
          <Link href="/account" className={s.tierBtnGhost}>
            Возобновить в кабинете
          </Link>
        </>
      ) : mine.status === 'past_due' ? (
        <>
          <span className={s.tierState}>Не удалось списать оплату</span>
          <Link href="/account" className={s.tierBtnGhost}>
            Проверить карту
          </Link>
        </>
      ) : (
        <span className={s.tierState}>✓ Ваш тариф · следующее списание {until}</span>
      );
  } else if (mine && tier.level < mine.tier.level) {
    action = <span className={s.note}>Входит в ваш тариф «{mine.tier.title}»</span>;
  } else {
    action = (
      <Link href={`/subscribe/${tier.id}`} className={s.tierBtn}>
        {mine ? 'Повысить тариф' : 'Подписаться'}
      </Link>
    );
  }

  return (
    <div className={isMine ? s.tierMine : s.tier}>
      <span className={s.tierTitle}>{tier.title}</span>
      <span className={s.price}>
        {formatSum(tier.priceMonthlyTiyin)} <small>в месяц</small>
      </span>
      {tier.description && <span className={s.tierDesc}>{tier.description}</span>}
      {action}
    </div>
  );
}
