'use client';

import Link from 'next/link';
import type { StudioMode, StudioSummary } from '@crevo/shared';
import { useT } from '../../../lib/i18n';
import { shows } from './mode';
import s from './studio.module.css';

/** Материалы разделов, которых нет в меню: они остаются у зрителей, и автор может к ним вернуться. */
export function HiddenSections({
  mode,
  summary,
}: {
  mode: StudioMode | null;
  summary: StudioSummary;
}) {
  const t = useT();
  const links = [
    ...(shows(mode, 'content')
      ? []
      : [
          { href: '/studio/posts', label: 'Публикации', count: summary.posts },
          { href: '/studio/live', label: 'Эфиры', count: summary.lives },
        ]),
    ...(shows(mode, 'courses')
      ? []
      : [
          { href: '/studio/courses', label: 'Курсы', count: summary.courses },
          {
            href: '/studio/homework',
            label: 'Домашние задания на проверку',
            count: summary.homeworkToReview,
          },
        ]),
  ].filter((x) => x.count > 0);
  if (links.length === 0) return null;
  return (
    <div className={s.hiddenNote}>
      <span>{t('Нет в меню, но у зрителей ничего не изменилось:')}</span>
      {links.map((x) => (
        <Link key={x.href} href={x.href}>
          {t(x.label)} ({x.count})
        </Link>
      ))}
    </div>
  );
}
