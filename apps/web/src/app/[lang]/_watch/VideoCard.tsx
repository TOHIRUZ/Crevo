'use client';

import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { creatorPath } from '../../../lib/api';
import { Avatar } from '../_site/Avatar';
import { timeAgo, viewsText, type WatchItem } from './format';
import {
  ClockCheckIcon,
  ClockIcon,
  DotsIcon,
  LockIcon,
  ShareIcon,
} from './icons';
import { Thumb } from './Thumb';
import { useWatchLater } from './useWatchLater';
import c from './cards.module.css';

export const watchPath = (id: string) => `/p/${id}`;

type MenuAction = { label: string; icon: ReactNode; onClick: () => void };

type Props = {
  post: WatchItem;
  /** grid: карточка в сетке; row: строка (история, поиск); compact: список «Следующее». */
  layout?: 'grid' | 'row' | 'compact';
  /** Дополнительные пункты меню (например, «Удалить из истории»). */
  actions?: MenuAction[];
  /** Крестик справа в строке: быстро убрать из списка. */
  onRemove?: () => void;
  removeLabel?: string;
};

/** Карточка поста в стиле видеоплатформы: обложка, автор, просмотры и меню. */
export function VideoCard({
  post,
  layout = 'grid',
  actions = [],
  onRemove,
  removeLabel,
}: Props) {
  const t = useT();
  const later = useWatchLater(post.id, post.stats.inWatchLater);
  const href = watchPath(post.id);
  const meta = (
    <span className={c.meta}>
      {viewsText(post.stats.views)}
      <span className={c.dot}>•</span>
      {timeAgo(post.publishedAt)}
    </span>
  );
  const lockChip = post.locked && (
    <span className={c.lockChip}>
      <LockIcon size={12} />{' '}
      {post.accessReason === 'higher_tier_required'
        ? t('Тариф «{0}»', post.minTier?.title)
        : t('Для подписчиков')}
    </span>
  );

  const menu = (
    <CardMenu
      items={[
        {
          label: later.saved
            ? t('Убрать из «Смотреть позже»')
            : t('Смотреть позже'),
          icon: later.saved ? (
            <ClockCheckIcon size={20} />
          ) : (
            <ClockIcon size={20} />
          ),
          onClick: () => void later.toggle(),
        },
        {
          label: t('Скопировать ссылку'),
          icon: <ShareIcon size={20} />,
          onClick: () =>
            void navigator.clipboard?.writeText(
              `${window.location.origin}${href}`,
            ),
        },
        ...actions,
      ]}
    />
  );

  const hoverLater = (
    <button
      type="button"
      className={`${c.hoverLater} ${later.saved ? c.hoverLaterOn : ''}`}
      onClick={(e) => {
        e.preventDefault();
        void later.toggle();
      }}
      title={
        later.saved ? t('Добавлено в «Смотреть позже»') : t('Смотреть позже')
      }
      aria-label={
        later.saved ? t('Убрать из «Смотреть позже»') : t('Смотреть позже')
      }
      aria-pressed={later.saved}
    >
      {later.saved ? <ClockCheckIcon size={18} /> : <ClockIcon size={18} />}
    </button>
  );

  if (layout === 'grid') {
    return (
      <article className={c.card}>
        <Link href={href} className={c.thumbLink} aria-label={post.title}>
          <Thumb post={post} />
          {hoverLater}
        </Link>
        <div className={c.info}>
          <Link
            href={creatorPath(post.creator.handle)}
            className={c.avatarLink}
            aria-label={post.creator.displayName}
          >
            <Avatar
              name={post.creator.displayName}
              url={post.creator.avatarUrl}
              size={36}
            />
          </Link>
          <div className={c.text}>
            <Link href={href} className={c.title} title={post.title}>
              {post.title}
            </Link>
            <Link href={creatorPath(post.creator.handle)} className={c.author}>
              {post.creator.displayName}
            </Link>
            {meta}
            {lockChip}
          </div>
          {menu}
        </div>
      </article>
    );
  }

  return (
    <article className={layout === 'compact' ? c.compact : c.row}>
      <Link href={href} className={c.thumbLink} aria-label={post.title}>
        <Thumb post={post} size={layout === 'compact' ? 'sm' : 'md'} />
        {layout === 'row' && !onRemove && hoverLater}
      </Link>
      <div className={c.text}>
        <Link href={href} className={c.title} title={post.title}>
          {post.title}
        </Link>
        {layout === 'row' ? (
          <>
            {meta}
            <Link
              href={creatorPath(post.creator.handle)}
              className={c.authorRow}
            >
              <Avatar
                name={post.creator.displayName}
                url={post.creator.avatarUrl}
                size={24}
              />
              {post.creator.displayName}
            </Link>
            {post.teaser && <p className={c.teaser}>{post.teaser}</p>}
          </>
        ) : (
          <>
            <Link href={creatorPath(post.creator.handle)} className={c.author}>
              {post.creator.displayName}
            </Link>
            {meta}
          </>
        )}
        {lockChip}
      </div>
      <div className={c.rowSide}>
        {onRemove && (
          <button
            type="button"
            className={c.removeBtn}
            onClick={onRemove}
            title={removeLabel}
            aria-label={removeLabel}
          >
            ×
          </button>
        )}
        {menu}
      </div>
    </article>
  );
}

function CardMenu({ items }: { items: MenuAction[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) =>
      !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={c.menuWrap} ref={ref}>
      <button
        type="button"
        className={c.menuBtn}
        onClick={() => setOpen((o) => !o)}
        aria-label={t('Действия')}
        aria-expanded={open}
      >
        <DotsIcon size={20} />
      </button>
      {open && (
        <div className={c.menu} role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={c.menuItem}
              onClick={() => {
                item.onClick();
                setOpen(false);
              }}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
