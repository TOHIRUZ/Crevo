import type { PostView } from '@crevo/shared';
import type { CreatorRef } from '../../lib/api';

/** Пост в списках видеоплатформы: всегда с автором. */
export type WatchItem = PostView & { creator: CreatorRef; watchedAt?: string; savedAt?: string };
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
  const fmt = (v: number) => (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toString().replace('.', ',');
  if (n < 1_000_000) return `${fmt(n / 1000)} тыс.`;
  return `${fmt(n / 1_000_000)} млн`;
}

export function viewsText(n: number) {
  if (n === 0) return 'Нет просмотров';
  return `${compactNumber(n)} ${n >= 1000 ? 'просмотров' : plural(n, 'просмотр', 'просмотра', 'просмотров')}`;
}

/** «5 минут назад», «3 дня назад», «2 месяца назад». */
export function timeAgo(iso: string, now = Date.now()) {
  const sec = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  const steps: [number, [string, string, string]][] = [
    [60, ['секунду', 'секунды', 'секунд']],
    [60, ['минуту', 'минуты', 'минут']],
    [24, ['час', 'часа', 'часов']],
    [7, ['день', 'дня', 'дней']],
    [4.345, ['неделю', 'недели', 'недель']],
    [12, ['месяц', 'месяца', 'месяцев']],
    [Infinity, ['год', 'года', 'лет']],
  ];
  let v = sec;
  for (const [size, words] of steps) {
    if (v < size) {
      const n = Math.max(1, Math.floor(v));
      if (words[0] === 'секунду' && n < 60) return 'только что';
      return `${n} ${plural(n, ...words)} назад`;
    }
    v /= size;
  }
  return '';
}

export function audienceText(post: PostView) {
  if (post.visibility === 'public') return 'Открыт всем';
  if (post.visibility === 'tier') return `Тариф «${post.minTier?.title ?? ''}» и выше`;
  return 'Для подписчиков';
}

/** Какой это пост для обложки: видео, фото или текст. */
export function postKind(post: PostView): 'video' | 'photo' | 'text' {
  if (post.mediaCount.video > 0) return 'video';
  if (post.mediaCount.image > 0) return 'photo';
  return 'text';
}

/** Метка «Новое»: вышло за последние 3 дня, а зритель ещё не открывал. */
export function isNew(post: PostView, now = Date.now()) {
  return !post.locked && !post.stats.myProgress && now - new Date(post.publishedAt).getTime() < 3 * 86_400_000;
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

/** Подпись группы в истории: «Сегодня», «Вчера» или дата. */
export function dayLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86_400_000);
  if (diff === 0) return 'Сегодня';
  if (diff === 1) return 'Вчера';
  if (diff < 7) return d.toLocaleDateString('ru-RU', { weekday: 'long' }).replace(/^./, (c) => c.toUpperCase());
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
