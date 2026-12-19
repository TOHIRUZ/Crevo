import { t, fmtDate } from '../../../lib/i18n';
import type { PostView } from '@crevo/shared';
import type { CreatorRef } from '../../../lib/api';

/** Пост в списках видеоплатформы: всегда с автором. */
export type WatchItem = PostView & {
  creator: CreatorRef;
  watchedAt?: string;
  savedAt?: string;
};
export type WatchPage = { items: WatchItem[]; nextCursor: string | null };

export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** 75 -> «1:15», 3725 -> «1:02:05». */
export function formatDuration(sec: number | null | undefined) {
  if (sec == null || !Number.isFinite(sec)) return '';
  const t = Math.max(0, Math.round(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** 1250 -> «1,2 тыс.», 3400000 -> «3,4 млн». */
export function compactNumber(n: number) {
  if (n < 1000) return String(n);
  const fmt = (v: number) =>
    (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10)
      .toString()
      .replace('.', ',');
  if (n < 1_000_000) return t('{0} тыс.', fmt(n / 1000));
  return t('{0} млн', fmt(n / 1_000_000));
}

export function viewsText(n: number) {
  if (n === 0) return t('Нет просмотров');
  return `${compactNumber(n)} ${n >= 1000 ? t('просмотров') : plural(n, t('просмотр'), t('просмотра'), t('просмотров'))}`;
}

/** «5 минут назад», «3 дня назад», «2 месяца назад». */
export function timeAgo(iso: string, now = Date.now()) {
  const sec = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  const steps: [number, [string, string, string]][] = [
    [60, [t('секунду'), t('секунды'), t('секунд')]],
    [60, [t('минуту'), t('минуты'), t('минут')]],
    [24, [t('час'), t('часа'), t('часов')]],
    [7, [t('день'), t('дня'), t('дней')]],
    [4.345, [t('неделю'), t('недели'), t('недель')]],
    [12, [t('месяц'), t('месяца'), t('месяцев')]],
    [Infinity, [t('год'), t('года'), t('лет')]],
  ];
  let v = sec;
  for (const [size, words] of steps) {
    if (v < size) {
      const n = Math.max(1, Math.floor(v));
      if (words[0] === 'секунду' && n < 60) return t('только что');
      return t('{0} {1} назад', n, plural(n, ...words));
    }
    v /= size;
  }
  return '';
}

export function audienceText(post: PostView) {
  if (post.visibility === 'public') return t('Открыт всем');
  if (post.visibility === 'tier')
    return t('Тариф «{0}» и выше', post.minTier?.title ?? '');
  return t('Для подписчиков');
}

/** Какой это пост для обложки: видео (своё или YouTube и др.), фото, аудио или текст. */
export function postKind(post: PostView): 'video' | 'photo' | 'audio' | 'text' {
  if (post.mediaCount.video > 0 || post.mediaCount.embed > 0) return 'video';
  if (post.mediaCount.image > 0) return 'photo';
  if (post.mediaCount.audio > 0) return 'audio';
  return 'text';
}

/** Метка «Новое»: вышло за последние 3 дня, а зритель ещё не открывал. */
export function isNew(post: PostView, now = Date.now()) {
  return (
    !post.locked &&
    !post.stats.myProgress &&
    now - new Date(post.publishedAt).getTime() < 3 * 86_400_000
  );
}

/** Доля просмотренного (0..1) для полоски на обложке. */
export function progressFraction(post: PostView) {
  const p = post.stats.myProgress;
  const dur = p?.durationSec ?? post.videoDurationSec;
  if (!p || !dur) return 0;
  return p.completed ? 1 : Math.min(1, p.positionSec / dur);
}

/** Мягкие фирменные градиенты для обложек без картинки: выбираются по id поста. */
const GRADIENTS = [
  'linear-gradient(135deg, #7b3aed 0%, #d6337a 100%)',
  'linear-gradient(135deg, #5b2bd6 0%, #2d7ff9 100%)',
  'linear-gradient(135deg, #d6337a 0%, #f08a24 100%)',
  'linear-gradient(135deg, #3b1d7a 0%, #7b3aed 100%)',
  'linear-gradient(135deg, #0f9b8e 0%, #5b2bd6 100%)',
  'linear-gradient(135deg, #b3245f 0%, #5b2bd6 100%)',
];
export function gradientFor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}

/** Фон закрытого поста: обложка автора (если есть), иначе фирменный градиент. */
export function lockedBackground(post: Pick<PostView, 'id' | 'cover'>) {
  const url = post.cover?.status === 'ready' ? post.cover.url : null;
  return url
    ? `center / cover no-repeat url("${url.replace(/"/g, '%22')}"), ${gradientFor(post.id)}`
    : gradientFor(post.id);
}

/** Подпись группы в истории: «Сегодня», «Вчера» или дата. */
export function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const start = (x: Date) =>
    new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return t('Сегодня');
  if (diff === 1) return t('Вчера');
  if (diff < 7)
    return fmtDate(d, { weekday: 'long' }).replace(/^./, (c) =>
      c.toUpperCase(),
    );
  return fmtDate(d, {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}
