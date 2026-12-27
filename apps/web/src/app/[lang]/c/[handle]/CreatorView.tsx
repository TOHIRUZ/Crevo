'use client';

import { useT, fmtDate } from '../../../../lib/i18n';
import Link from 'next/link';
import { use, useCallback, useEffect, useState, type ReactNode } from 'react';
import type { CourseSummary, PostView } from '@crevo/shared';
import {
  api,
  ApiRequestError,
  errorText,
  formatSum,
  type CreatorPage,
  type CreatorTier,
} from '../../../../lib/api';
import f from '../../_auth/form.module.css';
import { Avatar } from '../../_site/Avatar';
import { plural, postKind, type WatchItem } from '../../_watch/format';
import { MessageButton } from '../../messages/MessageButton';
import { LiveRow, useLiveLists } from '../../_live/LiveCards';
import { LoadMore, SkeletonGrid } from '../../_watch/Lists';
import { useSignedIn } from '../../_watch/session';
import { VideoCard } from '../../_watch/VideoCard';
import c from '../../_watch/cards.module.css';
import s from './creator.module.css';
import { CourseCard } from '../../_course/CourseCard';
import cs from '../../_course/course.module.css';

type Page = { items: PostView[]; nextCursor: string | null };

const TABS = [
  { id: 'all', label: 'Главная' },
  { id: 'video', label: 'Видео' },
  { id: 'photo', label: 'Фото' },
  { id: 'audio', label: 'Аудио' },
  { id: 'text', label: 'Тексты' },
  { id: 'courses', label: 'Курсы' },
  { id: 'tiers', label: 'Подписка' },
] as const;
type Tab = (typeof TABS)[number]['id'];

export function CreatorView({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const t = useT();
  // Сегмент может прийти как есть или в URL-кодировке; @ в начале убираем на всякий случай.
  const handle = decodeURIComponent(use(params).handle)
    .replace(/^@/, '')
    .toLowerCase();
  const signedIn = useSignedIn();
  const lives = useLiveLists(handle, signedIn !== null);
  const [creator, setCreator] = useState<CreatorPage | null>(null);
  const [posts, setPosts] = useState<PostView[] | null>(null);
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [tab, setTab] = useState<Tab>('all');

  const fetchPosts = useCallback(
    (after: string | null) =>
      api<Page>(
        `/creators/${encodeURIComponent(handle)}/posts${after ? `?cursor=${encodeURIComponent(after)}` : ''}`,
        { auth: true },
      ),
    [handle],
  );

  useEffect(() => {
    if (signedIn === null) return;
    let cancelled = false;
    Promise.all([
      api<CreatorPage>(`/creators/${encodeURIComponent(handle)}`, {
        auth: true,
      }),
      fetchPosts(null),
      api<{ items: CourseSummary[] }>(
        `/creators/${encodeURIComponent(handle)}/courses`,
        { auth: true },
      ).catch(() => ({ items: [] as CourseSummary[] })),
    ])
      .then(([cr, page, cs]) => {
        if (cancelled) return;
        setCreator(cr);
        setCourses(cs.items);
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
        <h1 className={f.title}>{t('Автор не найден')}</h1>
        <p className={f.muted}>
          {t('Страницы crevo.uz/@{0} нет. Проверьте адрес.', handle)}
        </p>
        <Link href="/browse" className={f.linkBtn}>
          {t('На главную')}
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
  const ref = {
    id: creator.id,
    handle: creator.handle,
    displayName: creator.displayName,
    avatarUrl: creator.avatarUrl,
  };
  const items: WatchItem[] = posts.map((post) => ({ ...post, creator: ref }));
  const shown =
    tab === 'all' || tab === 'tiers'
      ? items
      : items.filter((post) => postKind(post) === tab);
  const minPrice = creator.tiers.length
    ? Math.min(...creator.tiers.map((t) => t.priceMonthlyTiyin))
    : null;

  return (
    <div className={s.wrap}>
      <div
        className={s.cover}
        style={
          creator.coverUrl
            ? { backgroundImage: `url(${creator.coverUrl})` }
            : undefined
        }
      />
      <div className={s.head}>
        <Avatar name={creator.displayName} url={creator.avatarUrl} size={128} />
        <div className={s.headText}>
          <h1 className={s.name}>{creator.displayName}</h1>
          <div className={s.sub}>
            <strong>@{creator.handle}</strong>
            <span>·</span>
            <span>
              {creator.subscriberCount}{' '}
              {plural(
                creator.subscriberCount,
                t('подписчик'),
                t('подписчика'),
                t('подписчиков'),
              )}
            </span>
            <span>·</span>
            <span>
              {posts.length}
              {cursor ? '+' : ''}{' '}
              {plural(
                posts.length,
                t('публикация'),
                t('публикации'),
                t('публикаций'),
              )}
            </span>
          </div>
          {creator.bio && <p className={s.bio}>{creator.bio}</p>}
          <div className={s.headActions}>
            {isOwner ? (
              <Link href="/studio" className={s.btnGhost}>
                {t('Кабинет автора')}
              </Link>
            ) : subscribed ? (
              <button
                type="button"
                className={s.btnGhost}
                onClick={() => setTab('tiers')}
              >
                {t('✓ Вы подписаны · {0}', mine.tier.title)}
              </button>
            ) : (
              minPrice !== null && (
                <button
                  type="button"
                  className={s.btn}
                  onClick={() => setTab('tiers')}
                >
                  {t('Подписаться от {0} в месяц', formatSum(minPrice))}
                </button>
              )
            )}
            {!isOwner && subscribed && creator.acceptMessages && (
              <MessageButton creatorId={creator.id} className={s.btnGhost} />
            )}
            {!isOwner && (
              <Link href={`/donate/${creator.handle}`} className={s.btnGhost}>
                {t('♥ Поддержать')}
              </Link>
            )}
          </div>
        </div>
      </div>
      {isOwner && (
        <div className={s.owner}>
          {t('Так вашу страницу видят зрители. Посты и тарифы меняются в')}{' '}
          <Link href="/studio">{t('кабинете автора')}</Link>.
        </div>
      )}

      <LiveRow lists={lives} title={t('Эфиры')} withUpcoming />

      <div className={s.tabs} role="tablist">
        {TABS.filter((x) => x.id !== 'courses' || courses.length > 0).map(
          (x) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={tab === x.id}
              className={`${s.tab} ${tab === x.id ? s.tabOn : ''}`}
              onClick={() => setTab(x.id)}
            >
              {t(x.label)}
            </button>
          ),
        )}
      </div>

      {(tab === 'courses' || (tab === 'all' && courses.length > 0)) && (
        <section className={s.courses}>
          {tab === 'all' && <h2 className={s.coursesTitle}>{t('Курсы')}</h2>}
          <div className={cs.grid}>
            {(tab === 'all' ? courses.slice(0, 3) : courses).map((course) => (
              <CourseCard key={course.id} course={course} showAuthor={false} />
            ))}
          </div>
        </section>
      )}

      {tab === 'courses' ? null : tab === 'tiers' ? (
        <section id="tiers" className={s.tiers}>
          {creator.tiers.length === 0 && (
            <div className={s.empty}>{t('Автор ещё не открыл подписку.')}</div>
          )}
          {creator.tiers.map((tier) => (
            <TierCard key={tier.id} tier={tier} mine={mine} isOwner={isOwner} />
          ))}
          {creator.tiers.length > 0 && !isOwner && (
            <p className={s.note}>
              {t(
                'Оплата картой UzCard или Humo через Payme или Click. Списание раз в месяц, отменить можно в любой момент в кабинете.',
              )}
            </p>
          )}
        </section>
      ) : shown.length === 0 &&
        tab === 'all' &&
        courses.length > 0 ? null : shown.length === 0 ? (
        <div className={s.empty}>
          {tab === 'all'
            ? t('Здесь пока нет публикаций.')
            : t('В этом разделе пока ничего нет.')}
        </div>
      ) : (
        <div className={c.grid}>
          {shown.map((post) => (
            <VideoCard key={post.id} post={post} />
          ))}
        </div>
      )}
      {tab !== 'tiers' && tab !== 'courses' && cursor && (
        <LoadMore onMore={() => void more()} loading={loadingMore} />
      )}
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
  const t = useT();
  const isMine = mine?.tier.id === tier.id;
  const until = mine ? fmtDate(new Date(mine.currentPeriodEnd)) : '';
  let action: ReactNode = null;
  if (isOwner) action = null;
  else if (isMine) {
    action =
      mine.status === 'canceled' ? (
        <>
          <span className={s.tierState}>
            {t('Подписка отменена, доступ до {0}', until)}
          </span>
          <Link href="/account" className={s.tierBtnGhost}>
            {t('Возобновить в кабинете')}
          </Link>
        </>
      ) : mine.status === 'past_due' ? (
        <>
          <span className={s.tierState}>{t('Не удалось списать оплату')}</span>
          <Link href={`/renew/${mine.id}`} className={s.tierBtnGhost}>
            {t('Оплатить')}
          </Link>
        </>
      ) : (
        <span className={s.tierState}>
          {t('✓ Ваш тариф · следующее списание {0}', until)}
        </span>
      );
  } else if (mine && tier.level < mine.tier.level) {
    action = (
      <span className={s.note}>
        {t('Входит в ваш тариф «{0}»', mine.tier.title)}
      </span>
    );
  } else {
    action = (
      <Link href={`/subscribe/${tier.id}`} className={s.tierBtn}>
        {mine ? t('Повысить тариф') : t('Подписаться')}
      </Link>
    );
  }

  return (
    <div className={isMine ? s.tierMine : s.tier}>
      <span className={s.tierTitle}>{tier.title}</span>
      <span className={s.price}>
        {formatSum(tier.priceMonthlyTiyin)} <small>{t('в месяц')}</small>
      </span>
      {tier.trialDays > 0 && !isMine && (
        <span className={s.trial}>
          {t('{0} дней бесплатно для новых подписчиков', tier.trialDays)}
        </span>
      )}
      {tier.description && (
        <span className={s.tierDesc}>{tier.description}</span>
      )}
      {action}
    </div>
  );
}
