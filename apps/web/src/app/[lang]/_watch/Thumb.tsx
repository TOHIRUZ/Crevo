'use client';

import { useT } from '../../../lib/i18n';
import { useState } from 'react';
import type { PostView } from '@crevo/shared';
import {
  audienceText,
  formatDuration,
  gradientFor,
  lockedBackground,
  isNew,
  postKind,
  progressFraction,
} from './format';
import { LockIcon, PhotoIcon, TextIcon } from './icons';
import { MusicIcon } from '../_post/icons';
import c from './cards.module.css';

/**
 * Обложка поста 16:9. Видео: кадр из Mux или первый кадр файла; фото: первая фотография;
 * текст: фирменный градиент с заголовком. Обложка автора важнее всего. Закрытый пост: обложка
 * (или градиент) под замком, содержимое не грузится.
 */
export function Thumb({
  post,
  size = 'md',
}: {
  post: PostView;
  size?: 'sm' | 'md' | 'lg';
}) {
  const t = useT();
  const kind = postKind(post);
  const video = post.media.find(
    (m) => m.kind === 'video' && m.status === 'ready',
  );
  const image = post.media.find(
    (m) => m.kind === 'image' && m.status === 'ready',
  );
  // Видео с YouTube: превью площадки.
  const embedThumb = post.embeds.find((e) => e.thumbnailUrl)?.thumbnailUrl;
  const audioDuration = post.media.find((m) => m.kind === 'audio')?.durationSec;
  const [metaDuration, setMetaDuration] = useState<number | null>(null);
  const duration =
    post.videoDurationSec ??
    video?.durationSec ??
    post.stats.myProgress?.durationSec ??
    metaDuration;
  const progress = progressFraction(post);

  let visual;
  if (post.locked) {
    visual = (
      <div
        className={c.thumbLocked}
        data-cover={post.cover?.url ? '' : undefined}
        style={{ background: lockedBackground(post) }}
      >
        <span className={c.thumbLockIcon}>
          <LockIcon size={size === 'sm' ? 18 : 24} />
        </span>
        {size !== 'sm' && (
          <span className={c.thumbLockText}>{audienceText(post)}</span>
        )}
      </div>
    );
  } else if (post.cover?.status === 'ready' && post.cover.url) {
    // Обложка, которую выбрал автор, важнее кадра из видео.
    // eslint-disable-next-line @next/next/no-img-element
    visual = (
      <img className={c.thumbImg} src={post.cover.url} alt="" loading="lazy" />
    );
  } else if (kind === 'video' && video?.posterUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    visual = (
      <img className={c.thumbImg} src={video.posterUrl} alt="" loading="lazy" />
    );
  } else if (kind === 'video' && video?.url) {
    // Тестовый режим без Mux: кадра-обложки нет, показываем начало файла.
    visual = (
      <video
        className={c.thumbImg}
        src={`${video.url}#t=0.5`}
        preload="metadata"
        muted
        playsInline
        tabIndex={-1}
        onLoadedMetadata={(e) => setMetaDuration(e.currentTarget.duration)}
      />
    );
  } else if (kind === 'video' && !video && embedThumb) {
    // eslint-disable-next-line @next/next/no-img-element
    visual = (
      <img className={c.thumbImg} src={embedThumb} alt="" loading="lazy" />
    );
  } else if (image?.url) {
    // eslint-disable-next-line @next/next/no-img-element
    visual = (
      <img className={c.thumbImg} src={image.url} alt="" loading="lazy" />
    );
  } else if (kind === 'video' && video) {
    visual = (
      <div className={c.thumbText} style={{ background: gradientFor(post.id) }}>
        <span className={c.thumbTextSmall}>{t('Видео обрабатывается')}</span>
      </div>
    );
  } else {
    visual = (
      <div className={c.thumbText} style={{ background: gradientFor(post.id) }}>
        <span className={c.thumbQuote}>{post.title}</span>
      </div>
    );
  }

  return (
    <div className={`${c.thumb} ${size === 'sm' ? c.thumbSm : ''}`}>
      {visual}
      {isNew(post) && <span className={c.newBadge}>{t('Новое')}</span>}
      <div className={c.thumbBadges}>
        {kind === 'video' && duration ? (
          <span className={c.badge}>{formatDuration(duration)}</span>
        ) : kind === 'photo' ? (
          <span className={c.badge}>
            <PhotoIcon size={13} /> {post.mediaCount.image}
          </span>
        ) : kind === 'audio' ? (
          <span className={c.badge}>
            <MusicIcon size={13} />{' '}
            {audioDuration ? formatDuration(audioDuration) : t('Аудио')}
          </span>
        ) : kind === 'text' ? (
          <span className={c.badge}>
            <TextIcon size={13} /> {t('Текст')}
          </span>
        ) : null}
      </div>
      {progress > 0 && (
        <div className={c.progress}>
          <span style={{ width: `${Math.max(progress * 100, 3)}%` }} />
        </div>
      )}
    </div>
  );
}
