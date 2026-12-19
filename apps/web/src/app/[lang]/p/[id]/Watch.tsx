'use client';

import type { Translate } from '@crevo/shared';
import { useT, fmtDate } from '../../../../lib/i18n';
import Link from 'next/link';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import type { PostView } from '@crevo/shared';
import {
  api,
  formatSum,
  ApiRequestError,
  creatorPath,
  errorText,
  getToken,
  type CreatorPage,
} from '../../../../lib/api';
import { Avatar } from '../../_site/Avatar';
import { Comments, Reactions } from '../../_site/PostActions';
import { PollCard } from '../../_site/Poll';
import { ReportButton } from '../../_site/ReportButton';
import { VideoPlayer, type TimeEvent } from '../../_site/VideoPlayer';
import {
  AudioStage,
  EmbedPlayer,
  Materials,
  Slideshow,
  pickStage,
} from '../../_post/PostContent';
import { mediaSummary } from '../../studio/format';
import {
  audienceText,
  formatDuration,
  gradientFor,
  lockedBackground,
  plural,
  postKind,
  timeAgo,
  viewsText,
  type WatchItem,
} from '../../_watch/format';
import {
  ChevronIcon,
  ClockCheckIcon,
  ClockIcon,
  LockIcon,
  ShareIcon,
} from '../../_watch/icons';
import { useSignedIn } from '../../_watch/session';
import { useWatchLater } from '../../_watch/useWatchLater';
import { VideoCard } from '../../_watch/VideoCard';
import p from '../../_watch/page.module.css';
import s from './watch.module.css';

/** Куда ведёт кнопка закрытого поста: повышение до нужного тарифа или выбор тарифа на странице автора. */
function unlockAction(post: PostView, handle: string, t: Translate) {
  if (post.accessReason === 'higher_tier_required' && post.minTier) {
    return {
      href: `/subscribe/${post.minTier.id}`,
      label: t('Перейти на «{0}»', post.minTier.title),
    };
  }
  if (post.accessReason === 'login_required' && !getToken()) {
    return {
      href: `${creatorPath(handle)}#tiers`,
      label: t('Оформить подписку'),
    };
  }
  return {
    href: `${creatorPath(handle)}#tiers`,
    label: t('Подписаться, чтобы смотреть'),
  };
}

/** Секунда, с которой продолжить: если начал, но не досмотрел. */
const resumeFrom = (post: PostView) => {
  const pr = post.stats.myProgress;
  return pr && !pr.completed && pr.positionSec >= 5 ? pr.positionSec : 0;
};

export function Watch({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  // Новый пост = новый экран: состояние предыдущего не переносится.
  return <WatchScreen key={id} id={id} />;
}

function WatchScreen({ id }: { id: string }) {
  const t = useT();
  const signedIn = useSignedIn();
  const [post, setPost] = useState<WatchItem | null>(null);
  const [creator, setCreator] = useState<CreatorPage | null>(null);
  const [related, setRelated] = useState<WatchItem[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (signedIn === null) return;
    let cancelled = false;
    api<WatchItem>(`/posts/${id}`, { auth: true })
      .then((loaded) => {
        if (cancelled) return;
        setPost(loaded);
        document.title = `${loaded.title} — ${loaded.creator.displayName} · Crevo`;
        // Открытый пост попадает в историю (позицию видео не трогаем).
        if (signedIn && !loaded.locked) {
          void api(`/posts/${id}/progress`, {
            method: 'PUT',
            body: { positionSec: loaded.stats.myProgress?.positionSec ?? 0 },
            auth: true,
          }).catch(() => undefined);
        }
        api<CreatorPage>(
          `/creators/${encodeURIComponent(loaded.creator.handle)}`,
          { auth: true },
        )
          .then((c) => !cancelled && setCreator(c))
          .catch(() => undefined);
      })
      .catch((err: unknown) => !cancelled && setError(err));
    api<{ items: WatchItem[] }>(`/posts/${id}/related`, { auth: true })
      .then((r) => !cancelled && setRelated(r.items))
      .catch(() => !cancelled && setRelated([]));
    window.scrollTo({ top: 0 });
    return () => {
      cancelled = true;
    };
  }, [id, signedIn]);

  if (error) {
    const missing = error instanceof ApiRequestError && error.status === 404;
    return (
      <div className={p.page}>
        <div className={p.empty}>
          <strong>
            {missing ? t('Публикация не найдена') : t('Не удалось загрузить')}
          </strong>
          <span>
            {missing
              ? t('Возможно, автор её удалил или ссылка неверная.')
              : errorText(error)}
          </span>
          <Link href="/browse" className={p.btn}>
            {t('На главную')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={s.layout}>
      <div className={s.primary}>
        {post ? (
          <Primary key={post.id} post={post} creator={creator} />
        ) : (
          <div className={s.stageSkeleton} />
        )}
      </div>
      <aside className={s.secondary}>
        <h2 className={s.nextTitle}>{t('Следующее')}</h2>
        {related === null ? (
          <div className={s.nextList}>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className={s.nextSkeleton} />
            ))}
          </div>
        ) : related.length === 0 ? (
          <p className={s.muted}>{t('Других публикаций пока нет.')}</p>
        ) : (
          <div className={s.nextList}>
            {related.map((r) => (
              <VideoCard key={r.id} post={r} layout="compact" />
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}

function Primary({
  post,
  creator,
}: {
  post: WatchItem;
  creator: CreatorPage | null;
}) {
  const t = useT();
  const kind = postKind(post);
  const later = useWatchLater(post.id, post.stats.inWatchLater);
  const [copied, setCopied] = useState(false);
  // Описание видео и фото свёрнуто до двух строк; текстовый пост открыт сразу.
  const collapsible =
    kind !== 'text' && Boolean(post.body && post.body !== post.teaser);
  const [expanded, setExpanded] = useState(!collapsible);
  const subscription = creator?.viewer?.subscription;
  const isOwner = creator?.viewer?.isOwner ?? false;
  const subscribed = subscription && subscription.status !== 'expired';

  async function share() {
    const url = `${window.location.origin}/p/${post.id}`;
    if (navigator.share) {
      await navigator.share({ title: post.title, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const date = fmtDate(new Date(post.publishedAt), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const media = mediaSummary(post.mediaCount);

  return (
    <>
      <Stage post={post} />
      {(kind === 'text' || kind === 'audio') && !post.locked ? (
        <div className={s.titleGap} />
      ) : (
        <h1 className={s.title}>{post.title}</h1>
      )}

      <div className={s.ownerRow}>
        <div className={s.owner}>
          <Link
            href={creatorPath(post.creator.handle)}
            className={s.ownerAvatar}
          >
            <Avatar
              name={post.creator.displayName}
              url={post.creator.avatarUrl}
              size={42}
            />
          </Link>
          <div className={s.ownerText}>
            <Link
              href={creatorPath(post.creator.handle)}
              className={s.ownerName}
            >
              {post.creator.displayName}
            </Link>
            <span className={s.muted}>
              {creator
                ? `${creator.subscriberCount} ${plural(creator.subscriberCount, t('подписчик'), t('подписчика'), t('подписчиков'))}`
                : `@${post.creator.handle}`}
            </span>
          </div>
          {isOwner ? (
            <Link href={`/studio/post?id=${post.id}`} className={s.subscribed}>
              {t('Редактировать')}
            </Link>
          ) : subscribed ? (
            <Link
              href="/account"
              className={s.subscribed}
              title={t('Тариф «{0}»', subscription.tier.title)}
            >
              {t('Вы подписаны')}
            </Link>
          ) : (
            <Link
              href={`${creatorPath(post.creator.handle)}#tiers`}
              className={s.subscribe}
            >
              {t('Подписаться')}
            </Link>
          )}
        </div>
        <div className={s.actions}>
          <Reactions post={post} />
          <button
            type="button"
            className={`${s.actionBtn} ${later.saved ? s.actionOn : ''}`}
            onClick={() => void later.toggle()}
            aria-pressed={later.saved}
          >
            {later.saved ? (
              <ClockCheckIcon size={20} />
            ) : (
              <ClockIcon size={20} />
            )}
            {later.saved ? t('Сохранено') : t('Смотреть позже')}
          </button>
          <button
            type="button"
            className={s.actionBtn}
            onClick={() => void share()}
          >
            <ShareIcon size={20} />
            {copied ? t('Ссылка скопирована') : t('Поделиться')}
          </button>
          <ReportButton
            target={{ postId: post.id }}
            className={s.actionBtn}
            label={`⚑ ${t('Пожаловаться')}`}
          />
        </div>
      </div>

      {post.poll && (
        <div className={s.pollGap}>
          <PollCard key={post.poll.id} poll={post.poll} />
        </div>
      )}
      {post.locked && post.hasPoll && (
        <p className={s.pollLocked}>
          {t('В посте опрос: голосовать могут подписчики.')}
        </p>
      )}

      <div
        className={`${s.desc} ${expanded ? '' : s.descCollapsed}`}
        onClick={() => !expanded && setExpanded(true)}
      >
        <div className={s.descMeta}>
          <strong>{viewsText(post.stats.views)}</strong>
          <strong title={date}>{timeAgo(post.publishedAt)}</strong>
          <span className={s.tag}>{audienceText(post)}</span>
          {media && <span className={s.tag}>{media}</span>}
        </div>
        {post.teaser && <p className={s.teaser}>{post.teaser}</p>}
        {post.body && post.body !== post.teaser && (
          <div className={kind === 'text' ? s.article : s.body}>
            {post.body}
          </div>
        )}
        {post.locked && (
          <p className={s.muted}>
            {t('Полный текст и файлы откроются после подписки.')}
          </p>
        )}
        {!expanded ? (
          <button type="button" className={s.more}>
            {t('ещё')}
          </button>
        ) : (
          collapsible && (
            <button
              type="button"
              className={s.more}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded(false);
              }}
            >
              {t('Свернуть')}
            </button>
          )
        )}
      </div>

      <Materials post={post} stage={pickStage(post)} />

      <div className={s.commentsWrap}>
        <Comments post={post} />
      </div>
    </>
  );
}

/** Главная область: плеер, фото-карусель, обложка текста или экран «Оформите подписку». */
function Stage({ post }: { post: WatchItem }) {
  const t = useT();
  const signedIn = useSignedIn();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [startAt] = useState(() => resumeFrom(post));
  const [toast, setToast] = useState(startAt > 0);
  const lastSent = useRef(0);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(false), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  const report = useCallback(
    (positionSec: number, durationSec: number | null, event: TimeEvent) => {
      if (!signedIn || post.locked) return;
      const now = Date.now();
      if (event === 'tick' && now - lastSent.current < 10_000) return;
      lastSent.current = now;
      void api(`/posts/${post.id}/progress`, {
        method: 'PUT',
        body: { positionSec, durationSec },
        auth: true,
        keepalive: event === 'leave',
      }).catch(() => undefined);
    },
    [signedIn, post.id, post.locked],
  );

  if (post.locked) {
    const action = unlockAction(post, post.creator.handle, t);
    const media = mediaSummary(post.mediaCount);
    return (
      <div className={s.stage}>
        <div
          className={s.locked}
          data-cover={post.cover?.url ? '' : undefined}
          style={{ background: lockedBackground(post) }}
        >
          <span className={s.lockIcon}>
            <LockIcon size={30} />
          </span>
          <span className={s.lockedTitle}>
            {post.visibility === 'tier'
              ? t('Доступно на тарифе «{0}» и выше', post.minTier?.title)
              : t('Доступно подписчикам')}
          </span>
          {(media || post.videoDurationSec) && (
            <span className={s.lockedHint}>
              {t(
                'Внутри: {0} {1}',
                media,
                post.videoDurationSec
                  ? ` · ${formatDuration(post.videoDurationSec)}`
                  : '',
              )}
            </span>
          )}
          <Link href={action.href} className={s.cta}>
            {action.label}
          </Link>
          {post.priceTiyin && (
            <Link href={`/buy/${post.id}`} className={s.lockedLogin}>
              {t(
                'или купить только этот пост за {0}',
                formatSum(post.priceTiyin),
              )}
            </Link>
          )}
          {signedIn === false && (
            <Link
              href={`/login?next=${encodeURIComponent(`/p/${post.id}`)}`}
              className={s.lockedLogin}
            >
              {t('Уже подписаны? Войдите')}
            </Link>
          )}
        </div>
      </div>
    );
  }

  const stage = pickStage(post);
  if (stage.type === 'video') {
    const video = stage.media;
    if (video.status !== 'ready') {
      return (
        <div className={s.stage}>
          <div
            className={s.locked}
            style={{ background: gradientFor(post.id) }}
          >
            <span className={s.lockedTitle}>
              {video.status === 'errored'
                ? t('Видео не удалось обработать')
                : t('Видео обрабатывается')}
            </span>
            <span className={s.lockedHint}>
              {t('Загляните через несколько минут.')}
            </span>
          </div>
        </div>
      );
    }
    return (
      <div className={s.stage}>
        <VideoPlayer
          media={video}
          className={s.video}
          startAt={startAt}
          autoPlay
          onTime={report}
          videoRef={videoRef}
        />
        {toast && (
          <div className={s.toast}>
            {t('Продолжаем с {0}', formatDuration(startAt))}
            <button
              type="button"
              onClick={() => {
                if (videoRef.current) videoRef.current.currentTime = 0;
                setToast(false);
              }}
            >
              {t('Смотреть сначала')}
            </button>
          </div>
        )}
      </div>
    );
  }

  if (stage.type === 'embed')
    return <EmbedPlayer embed={stage.embed} autoLoad />;

  if (stage.type === 'photos') {
    if (post.imageLayout === 'slideshow' && stage.photos.length > 1) {
      const music = post.media.find(
        (m) => m.kind === 'audio' && m.status === 'ready' && m.url,
      );
      return (
        <Slideshow photos={stage.photos} sec={post.slideSec} music={music} />
      );
    }
    return <Gallery urls={stage.photos.map((m) => m.url!)} />;
  }

  if (stage.type === 'audio')
    return <AudioStage post={post} media={stage.media} />;

  return (
    <div className={s.textHero} style={{ background: gradientFor(post.id) }}>
      <span className={s.textHeroLabel}>{t('Публикация')}</span>
      <h1 className={s.textHeroTitle}>{post.title}</h1>
    </div>
  );
}

export function Gallery({ urls }: { urls: string[] }) {
  const t = useT();
  const [i, setI] = useState(0);
  const go = (d: number) => setI((x) => (x + d + urls.length) % urls.length);
  return (
    <div>
      <div className={s.stage}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={s.photo} src={urls[i]} alt="" />
        {urls.length > 1 && (
          <>
            <button
              type="button"
              className={`${s.nav} ${s.navLeft}`}
              onClick={() => go(-1)}
              aria-label={t('Предыдущее фото')}
            >
              <ChevronIcon dir="left" />
            </button>
            <button
              type="button"
              className={`${s.nav} ${s.navRight}`}
              onClick={() => go(1)}
              aria-label={t('Следующее фото')}
            >
              <ChevronIcon />
            </button>
            <span className={s.counter}>
              {i + 1} / {urls.length}
            </span>
          </>
        )}
      </div>
      {urls.length > 1 && (
        <div className={s.strip}>
          {urls.map((u, n) => (
            <button
              key={u}
              type="button"
              className={`${s.stripItem} ${n === i ? s.stripOn : ''}`}
              onClick={() => setI(n)}
              aria-label={t('Фото {0}', n + 1)}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
