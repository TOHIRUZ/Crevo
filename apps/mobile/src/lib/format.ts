import { t, fmtDate } from './i18n';
import {
  accessUntil,
  type PostView,
  type SubscriptionStatus,
} from '@crevo/shared';

export function dateText(iso: string) {
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return fmtDate(d, {
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

export function mediaSummary(c: PostView['mediaCount']) {
  const parts: string[] = [];
  if (c.image) parts.push(t('{0} фото', c.image));
  if (c.video || c.embed) parts.push(t('{0} видео', c.video + c.embed));
  if (c.audio) parts.push(t('{0} аудио', c.audio));
  if (c.file)
    parts.push(
      `${c.file} ${plural(c.file, t('файл'), t('файла'), t('файлов'))}`,
    );
  if (c.link)
    parts.push(
      `${c.link} ${plural(c.link, t('ссылка'), t('ссылки'), t('ссылок'))}`,
    );
  return parts.join(', ');
}

export function audienceText(post: PostView) {
  if (post.visibility === 'public') return t('Открыт всем');
  if (post.visibility === 'tier')
    return t('Тариф «{0}» и выше', post.minTier?.title ?? '');
  return t('Для подписчиков');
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
        ? t('Действует до {0}, не продлится', until)
        : t('Активна, продлится {0}', until);
    case 'past_due':
      return t('Не удалось списать оплату, доступ пока открыт');
    case 'canceled':
      return t('Отменена, доступ до {0}', until);
    default:
      return t('Закончилась');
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
  if (n === 0) return t('Нет просмотров');
  if (n >= 1000) {
    const v = n >= 1_000_000 ? n / 1_000_000 : n / 1000;
    const r = (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10)
      .toString()
      .replace('.', ',');
    return t('{0} {1} просмотров', r, n >= 1_000_000 ? 'млн' : 'тыс.');
  }
  return `${n} ${plural(n, t('просмотр'), t('просмотра'), t('просмотров'))}`;
}

/** «5 минут назад», «3 дня назад». */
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
      if (words[0] === 'секунду') return t('только что');
      const n = Math.max(1, Math.floor(v));
      return t('{0} {1} назад', n, plural(n, ...words));
    }
    v /= size;
  }
  return '';
}

/** Видео (своё или YouTube и др.), фото, аудио или текст. */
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
