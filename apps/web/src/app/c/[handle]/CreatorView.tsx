'use client';

import Link from 'next/link';
import { use, useCallback, useEffect, useState, type ReactNode } from 'react';
import type { PostView } from '@crevo/shared';
import { api, ApiRequestError, errorText, formatSum, type CreatorPage, type CreatorTier } from '../../../lib/api';
import f from '../../_auth/form.module.css';
import { Avatar } from '../../_site/Avatar';
import { plural, postKind, type WatchItem } from '../../_watch/format';
import { LoadMore, SkeletonGrid } from '../../_watch/Lists';
import { useSignedIn } from '../../_watch/session';
import { VideoCard } from '../../_watch/VideoCard';
import c from '../../_watch/cards.module.css';
import s from './creator.module.css';

type Page = { items: PostView[]; nextCursor: string | null };

const TABS = [
  { id: 'all', label: 'Главная' },
  { id: 'video', label: 'Видео' },
  { id: 'photo', label: 'Фото' },
  { id: 'text', label: 'Тексты' },
  { id: 'tiers', label: 'Подписка' },
] as const;
type Tab = (typeof TABS)[number]['id'];

export function CreatorView({ params }: { params: Promise<{ handle: string }> }) {
  // Сегмент может прийти как есть или в URL-кодировке; @ в начале убираем на всякий случай.
  const handle = decodeURIComponent(use(params).handle).replace(/^@/, '').toLowerCase();
  const signedIn = useSignedIn();
  const [creator, setCreator] = useState<CreatorPage | null>(null);
  const [posts, setPosts] = useState<PostView[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [tab, setTab] = useState<Tab>('all');

  const fetchPosts = useCallback(
    (after: string | null) =>
      api<Page>(`/creators/${encodeURIComponent(handle)}/posts${after ? `?cursor=${encodeURIComponent(after)}` : ''}`, { auth: true }),
    [handle],
  );

  useEffect(() => {
    if (signedIn === null) return;
    let cancelled = false;
    Promise.all([api<CreatorPage>(`/creators/${encodeURIComponent(handle)}`, { auth: true }), fetchPosts(null)])
      .then(([cr, page]) => {
        if (cancelled) return;
        setCreator(cr);
        setPosts(page.items);
        setCursor(page.nextCursor);
        document.title = `${cr.displayName} (@${cr.handle}) · Crevo`;
        // Якорь #tiers из закрытого поста: сразу показываем тарифы.
        if (window.location.hash === '#tiers') setTab('tiers');
      })
      .catch((err: unknown) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, [handle, fetchPosts, signedIn]);

  async function more() {
    if (!cursor || loadingMore) return;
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
        <Link href="/browse" className={f.linkBtn}>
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
  if (!creator || !posts) {
    return (
      <div className={s.wrap}>
        <div className={s.cover} />
        <SkeletonGrid className={c.grid} count={8} />
      </div>
    );
  }

  const mine = creator.viewer?.subscription ?? null;
  const isOwner = creator.viewer?.isOwner ?? false;
  const subscribed = mine && mine.status !== 'expired';
  const ref = { id: creator.id, handle: creator.handle, displayName: creator.displayName, avatarUrl: creator.avatarUrl };
  const items: WatchItem[] = posts.map((post) => ({ ...post, creator: ref }));
  const shown = tab === 'all' || tab === 'tiers' ? items : items.filter((post) => postKind(post) === tab);
  const minPrice = creator.tiers.length ? Math.min(...creator.tiers.map((t) => t.priceMonthlyTiyin)) : null;

  return (
    <div className={s.wrap}>
      <div className={s.cover} style={creator.coverUrl ? { backgroundImage: `url(${creator.coverUrl})` } : undefined} />
      <div className={s.head}>
        <Avatar name={creator.displayName} url={creator.avatarUrl} size={128} />
        <div className={s.headText}>
          <h1 className={s.name}>{creator.displayName}</h1>
          <div className={s.sub}>
            <strong>@{creator.handle}</strong>
            <span>·</span>
            <span>
              {creator.subscriberCount} {plural(creator.subscriberCount, 'подписчик', 'подписчика', 'подписчиков')}
            </span>
            <span>·</span>
            <span>
              {posts.length}
              {cursor ? '+' : ''} {plural(posts.length, 'публикация', 'публикации', 'публикаций')}
            </span>
          </div>
          {creator.bio && <p className={s.bio}>{creator.bio}</p>}
          <div className={s.headActions}>
            {isOwner ? (
              <Link href="/studio" className={s.btnGhost}>
                Кабинет автора
              </Link>
            ) : subscribed ? (
              <button type="button" className={s.btnGhost} onClick={() => setTab('tiers')}>
                ✓ Вы подписаны · {mine.tier.title}
              </button>
            ) : (
              minPrice !== null && (
                <button type="button" className={s.btn} onClick={() => setTab('tiers')}>
                  Подписаться от {formatSum(minPrice)} в месяц
                </button>
              )
            )}
          </div>
        </div>
      </div>
      {isOwner && (
        <div className={s.owner}>
          Так вашу страницу видят зрители. Посты и тарифы меняются в <Link href="/studio">кабинете автора</Link>.
        </div>
      )}

      <div className={s.tabs} role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`${s.tab} ${tab === t.id ? s.tabOn : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'tiers' ? (
        <section id="tiers" className={s.tiers}>
          {creator.tiers.length === 0 && <div className={s.empty}>Автор ещё не открыл подписку.</div>}
          {creator.tiers.map((t) => (
            <TierCard key={t.id} tier={t} mine={mine} isOwner={isOwner} />
          ))}
          {creator.tiers.length > 0 && !isOwner && (
            <p className={s.note}>Оплата картой UzCard или Humo через Payme или Click. Списание раз в месяц, отменить можно в любой момент в кабинете.</p>
          )}
        </section>
      ) : shown.length === 0 ? (
        <div className={s.empty}>{tab === 'all' ? 'Здесь пока нет публикаций.' : 'В этом разделе пока ничего нет.'}</div>
      ) : (
        <div className={c.grid}>
          {shown.map((post) => (
            <VideoCard key={post.id} post={post} />
          ))}
        </div>
      )}
      {tab !== 'tiers' && cursor && <LoadMore onMore={() => void more()} loading={loadingMore} />}
    </div>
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
