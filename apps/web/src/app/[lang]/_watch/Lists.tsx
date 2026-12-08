'use client';

import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import p from './page.module.css';

/** Подгрузка следующей страницы, когда низ списка появился на экране. */
export function LoadMore({
  onMore,
  loading,
}: {
  onMore: () => void;
  loading: boolean;
}) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onMore);
  useEffect(() => {
    cb.current = onMore;
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => entries[0]?.isIntersecting && cb.current(),
      { rootMargin: '600px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <div ref={ref} className={p.sentinel} />
      {loading && <div className={p.loadingMore}>{t('Загрузка…')}</div>}
    </>
  );
}

export function SkeletonGrid({
  count = 8,
  className,
}: {
  count?: number;
  className: string;
}) {
  const t = useT();
  return (
    <div className={className} aria-busy="true" aria-label={t('Загрузка')}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={p.skelCard}>
          <div className={p.skelThumb} />
          <div className={p.skelLine} style={{ width: '85%' }} />
          <div className={p.skelLine} style={{ width: '55%' }} />
        </div>
      ))}
    </div>
  );
}

export function Empty({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children?: ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div className={p.empty}>
      <span className={p.emptyIcon}>{icon}</span>
      <strong>{title}</strong>
      {children && <span>{children}</span>}
      {action && (
        <Link href={action.href} className={p.btn}>
          {action.label}
        </Link>
      )}
    </div>
  );
}
