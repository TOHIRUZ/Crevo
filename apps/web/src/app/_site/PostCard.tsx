import Link from 'next/link';
import type { PostView } from '@crevo/shared';
import { creatorPath, type CreatorRef } from '../../lib/api';
import { mediaSummary } from '../studio/format';
import { Avatar } from './Avatar';
import { PostActions } from './PostActions';
import s from './post.module.css';
import { VideoPlayer } from './VideoPlayer';

const dateText = (iso: string) => {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
};

/** Куда ведёт кнопка закрытого поста: повышение до нужного тарифа или выбор тарифа на странице автора. */
function unlockAction(post: PostView, handle: string) {
  if (post.accessReason === 'higher_tier_required' && post.minTier) {
    return { href: `/subscribe/${post.minTier.id}`, label: `Перейти на «${post.minTier.title}»` };
  }
  return { href: `${creatorPath(handle)}#tiers`, label: 'Подписаться, чтобы открыть' };
}

type Props = {
  post: PostView;
  handle: string;
  /** Показать автора над постом (в ленте). */
  creator?: CreatorRef;
};

/** Пост для зрителя: открытый целиком или закрытый с превью и кнопкой подписки. */
export function PostCard({ post, handle, creator }: Props) {
  const media = mediaSummary(post.mediaCount);
  const action = post.locked ? unlockAction(post, handle) : null;
  const audience =
    post.visibility === 'public'
      ? 'Открыт всем'
      : post.visibility === 'tier'
        ? `Тариф «${post.minTier?.title}» и выше`
        : 'Для подписчиков';

  return (
    <article className={s.card}>
      <div className={s.inner}>
        {creator && (
          <div className={s.by}>
            <Avatar name={creator.displayName} url={creator.avatarUrl} size={32} />
            <Link href={creatorPath(creator.handle)}>{creator.displayName}</Link>
            <span>· {dateText(post.publishedAt)}</span>
          </div>
        )}
        <h2 className={s.title}>{post.title}</h2>
        <div className={s.meta}>
          {!creator && <span>{dateText(post.publishedAt)}</span>}
          <span className={s.badge}>{audience}</span>
          {media && <span className={s.badge}>{media}</span>}
        </div>
        {post.teaser && <p className={s.teaser}>{post.teaser}</p>}
      </div>

      {action ? (
        <div className={s.locked}>
          <span className={s.lock}>🔒</span>
          <span className={s.lockedTitle}>
            {post.visibility === 'tier' ? `Доступно на тарифе «${post.minTier?.title}» и выше` : 'Доступно подписчикам'}
          </span>
          {media && <span className={s.lockedHint}>Внутри: {media}</span>}
          <Link href={action.href} className={s.cta}>
            {action.label}
          </Link>
        </div>
      ) : (
        <>
          {post.media.length > 0 && (
            <div className={s.gallery}>
              {post.media.map((m) =>
                m.status !== 'ready' ? (
                  <div key={m.id} className={s.mediaNote}>
                    {m.status === 'errored' ? 'Файл не удалось обработать' : 'Видео обрабатывается, загляните чуть позже'}
                  </div>
                ) : m.kind === 'video' ? (
                  <VideoPlayer key={m.id} media={m} className={s.video} />
                ) : (
                  <a key={m.id} href={m.url ?? '#'} target="_blank" rel="noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={m.url ?? ''} alt="" className={s.photo} loading="lazy" />
                  </a>
                ),
              )}
            </div>
          )}
          {post.body && (
            <div className={s.inner} style={post.media.length ? undefined : { paddingTop: 0 }}>
              <div className={s.body}>{post.body}</div>
            </div>
          )}
        </>
      )}
      <PostActions post={post} />
    </article>
  );
}
