import type { PostView } from '@crevo/shared';

export function dateText(iso: string) {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function mediaSummary(c: PostView['mediaCount']) {
  const parts: string[] = [];
  if (c.image) parts.push(`${c.image} фото`);
  if (c.video) parts.push(`${c.video} видео`);
  return parts.join(', ');
}

export function audienceText(post: PostView) {
  if (post.visibility === 'public') return 'Открыт всем';
  if (post.visibility === 'tier')
    return `Тариф «${post.minTier?.title ?? ''}» и выше`;
  return 'Для подписчиков';
}

/** Подписка даёт доступ: не истекла и период не закончился. */
export function isEntitled(sub: { status: string; currentPeriodEnd: string }) {
  return (
    sub.status !== 'expired' && new Date(sub.currentPeriodEnd) > new Date()
  );
}

export function subscriptionStatusText(sub: {
  status: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd?: boolean;
}) {
  const until = dateText(sub.currentPeriodEnd);
  switch (sub.status) {
    case 'active':
      return sub.cancelAtPeriodEnd
        ? `Действует до ${until}, не продлится`
        : `Активна, продлится ${until}`;
    case 'past_due':
      return 'Не удалось списать оплату, доступ пока открыт';
    case 'canceled':
      return `Отменена, доступ до ${until}`;
    default:
      return 'Закончилась';
  }
}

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

export function viewsText(n: number) {
  if (n === 0) return 'Нет просмотров';
  if (n >= 1000) {
    const v = n >= 1_000_000 ? n / 1_000_000 : n / 1000;
    const r = (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10)
      .toString()
      .replace('.', ',');
    return `${r} ${n >= 1_000_000 ? 'млн' : 'тыс.'} просмотров`;
  }
  return `${n} ${plural(n, 'просмотр', 'просмотра', 'просмотров')}`;
}

/** «5 минут назад», «3 дня назад». */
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
      if (words[0] === 'секунду') return 'только что';
      const n = Math.max(1, Math.floor(v));
      return `${n} ${plural(n, ...words)} назад`;
    }
    v /= size;
  }
  return '';
}

export function postKind(post: PostView): 'video' | 'photo' | 'text' {
  if (post.mediaCount.video > 0) return 'video';
  if (post.mediaCount.image > 0) return 'photo';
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

/** С какой секунды продолжить видео: начал, но не досмотрел. */
export function resumeFrom(post: PostView) {
  const p = post.stats.myProgress;
  return p && !p.completed && p.positionSec >= 5 ? p.positionSec : 0;
}

/** Фирменные цвета обложек без картинки, выбираются по id поста. */
const COVERS = [
  '#7b3aed',
  '#5b2bd6',
  '#c02a6e',
  '#3b1d7a',
  '#0f8f84',
  '#9c2a6a',
];
export function coverColor(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COVERS[h % COVERS.length];
}
