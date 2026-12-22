import {
  accessUntil,
  type PostView,
  type SubscriptionStatus,
} from '@crevo/shared';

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
  if (c.video || c.embed) parts.push(`${c.video + c.embed} видео`);
  if (c.audio) parts.push(`${c.audio} аудио`);
  if (c.file) parts.push(`файлов: ${c.file}`);
  if (c.link) parts.push(`ссылок: ${c.link}`);
  return parts.join(', ');
}

export function audienceText(post: PostView) {
  if (post.visibility === 'public') return 'Открыт всем';
  if (post.visibility === 'tier')
    return `Тариф «${post.minTier?.title ?? ''}» и выше`;
  return 'Для подписчиков';
}

/** Подписка даёт доступ сейчас, в том числе в льготный период после неудачного продления. */
export function isEntitled(sub: {
  status: SubscriptionStatus;
  currentPeriodEnd: string;
}) {
  return (accessUntil(sub) ?? 0) > new Date();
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

/** 754 -> «12:34», 3754 -> «1:02:34». */
export function formatDuration(sec: number | null | undefined) {
  if (sec == null || !Number.isFinite(sec)) return '';
  const t = Math.max(0, Math.round(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** С какой секунды продолжить видео поста (как на сайте и в телефоне): 0, если не смотрел или досмотрел. */
export function resumeFrom(post: PostView) {
  const p = post.stats?.myProgress;
  return p && !p.completed && p.positionSec >= 5 ? p.positionSec : 0;
}

/** Доля просмотренного для полоски на обложке (null: полоску не показываем). */
export function watchedFraction(post: PostView) {
  const p = post.stats?.myProgress;
  if (!p) return null;
  const dur = p.durationSec ?? post.videoDurationSec;
  if (p.completed) return 1;
  if (!dur || p.positionSec < 5) return null;
  return Math.min(p.positionSec / dur, 1);
}

/** Русское склонение: 1 урок, 2 урока, 5 уроков. */
export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
