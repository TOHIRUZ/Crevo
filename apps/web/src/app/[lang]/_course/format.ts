import type { CourseSummary, LessonOutline } from '@crevo/shared';
import { formatSum } from '../../../lib/api';
import { t } from '../../../lib/i18n';
import { plural } from '../_watch/format';

export const lessonsText = (n: number) =>
  `${n} ${plural(n, t('урок'), t('урока'), t('уроков'))}`;
export const modulesText = (n: number) =>
  `${n} ${plural(n, t('модуль'), t('модуля'), t('модулей'))}`;
export const studentsText = (n: number) =>
  `${n} ${plural(n, t('ученик'), t('ученика'), t('учеников'))}`;

/** 5400 -> «1 ч 30 мин», 600 -> «10 мин». */
export function hoursText(sec: number) {
  if (!sec) return '';
  const min = Math.max(1, Math.round(sec / 60));
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return t('{0} мин', m);
  return m ? t('{0} ч {1} мин', h, m) : t('{0} ч', h);
}

/** Кому открыт курс, коротко: для бейджа на карточке. */
export function accessBadge(
  c: Pick<CourseSummary, 'access' | 'minTier' | 'priceTiyin'>,
) {
  switch (c.access) {
    case 'free':
      return t('Бесплатно');
    case 'paid':
      return c.priceTiyin ? formatSum(c.priceTiyin) : t('Платный');
    case 'subscribers':
      return t('По подписке');
    case 'tier':
      return t('Тариф «{0}»', c.minTier?.title ?? '');
  }
}

/** Доля пройденного, 0..1. */
export const progressShare = (c: CourseSummary) =>
  c.myProgress && c.myProgress.total
    ? c.myProgress.completed / c.myProgress.total
    : 0;

export const coursePath = (id: string) => `/course/${id}`;
export const lessonPath = (id: string) => `/lesson/${id}`;

/** Первый урок курса, который можно открыть: для кнопки «Начать». */
export function firstOpenLesson(modules: { lessons: LessonOutline[] }[]) {
  for (const m of modules) for (const l of m.lessons) if (!l.locked) return l;
  return null;
}

/** Градиент-заглушка для курса без обложки. */
export function courseGradient(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `linear-gradient(135deg, hsl(${h} 70% 42%), hsl(${(h + 50) % 360} 75% 30%))`;
}
