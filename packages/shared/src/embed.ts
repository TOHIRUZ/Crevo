import { z } from 'zod';

/**
 * Внешнее содержимое в посте по ссылке: видео YouTube, Vimeo, Rutube или просто ссылка
 * (статья, Telegram-канал, магазин). Видео играет встроенный плеер площадки.
 */
export const embedProviderSchema = z.enum([
  'youtube',
  'vimeo',
  'rutube',
  'link',
]);
export type EmbedProvider = z.infer<typeof embedProviderSchema>;

/** Сколько ссылок можно добавить в один пост. */
export const MAX_EMBEDS_PER_POST = 10;

export type ParsedEmbed = {
  provider: EmbedProvider;
  /** Нормализованная ссылка (https). */
  url: string;
  /** id видео на площадке; null для обычной ссылки. */
  externalId: string | null;
  /** С какой секунды начать (?t=90 у YouTube). */
  startSec: number | null;
};

const YT_ID = /^[\w-]{11}$/;

/** «1h2m3s», «90s» или «90» в секунды. */
function parseTime(raw: string | null): number | null {
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return Number(raw) || null;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(raw);
  if (!m || !m[0]) return null;
  const sec =
    Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
  return sec || null;
}

/**
 * Разбирает ссылку автора. null: это не ссылка http(s).
 * Понимает youtube.com/watch?v=, youtu.be/, /shorts/, /live/, /embed/, m.youtube.com,
 * vimeo.com/123, vimeo.com/123/hash (видео по ссылке), player.vimeo.com/video/123,
 * rutube.ru/video/<id>/. Всё остальное становится обычной ссылкой.
 */
export function parseEmbedUrl(input: string): ParsedEmbed | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password) return null;
  u.protocol = 'https:';
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
  const parts = u.pathname.split('/').filter(Boolean);

  if (
    host === 'youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be'
  ) {
    let id: string | null = null;
    if (host === 'youtu.be') id = parts[0] ?? null;
    else if (parts[0] === 'watch') id = u.searchParams.get('v');
    else if (['shorts', 'live', 'embed', 'v'].includes(parts[0] ?? ''))
      id = parts[1] ?? null;
    if (id && YT_ID.test(id)) {
      const startSec = parseTime(
        u.searchParams.get('t') ?? u.searchParams.get('start'),
      );
      return {
        provider: 'youtube',
        externalId: id,
        startSec,
        url: `https://www.youtube.com/watch?v=${id}${startSec ? `&t=${startSec}` : ''}`,
      };
    }
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const rest = parts[0] === 'video' ? parts.slice(1) : parts;
    const id = rest[0];
    if (id && /^\d{5,12}$/.test(id)) {
      // У видео «по ссылке» (unlisted) второй кусок пути или ?h= — ключ доступа.
      const hash = rest[1] ?? u.searchParams.get('h');
      const safeHash = hash && /^[\da-f]{6,20}$/i.test(hash) ? hash : null;
      return {
        provider: 'vimeo',
        externalId: safeHash ? `${id}:${safeHash}` : id,
        startSec: null,
        url: `https://vimeo.com/${id}${safeHash ? `/${safeHash}` : ''}`,
      };
    }
  }

  if (host === 'rutube.ru') {
    const at =
      parts[0] === 'play' && parts[1] === 'embed'
        ? 2
        : parts[0] === 'video' || parts[0] === 'shorts'
          ? 1
          : -1;
    const id = at > 0 ? parts[at] : undefined;
    if (id && /^[\da-f]{32}$/i.test(id)) {
      return {
        provider: 'rutube',
        externalId: id.toLowerCase(),
        startSec: parseTime(u.searchParams.get('t')),
        url: `https://rutube.ru/video/${id.toLowerCase()}/`,
      };
    }
  }

  u.hash = '';
  return {
    provider: 'link',
    externalId: null,
    startSec: null,
    url: u.toString(),
  };
}

/** Адрес плеера для <iframe>. null у обычной ссылки. */
export function embedPlayerUrl(e: {
  provider: EmbedProvider;
  externalId: string | null;
  startSec?: number | null;
}): string | null {
  if (!e.externalId) return null;
  switch (e.provider) {
    case 'youtube':
      // youtube-nocookie: без рекламных cookie, пока зритель не нажал «играть».
      return `https://www.youtube-nocookie.com/embed/${e.externalId}?rel=0&modestbranding=1&playsinline=1${e.startSec ? `&start=${e.startSec}` : ''}`;
    case 'vimeo': {
      const [id, hash] = e.externalId.split(':');
      return `https://player.vimeo.com/video/${id}?dnt=1${hash ? `&h=${hash}` : ''}`;
    }
    case 'rutube':
      return `https://rutube.ru/play/embed/${e.externalId}${e.startSec ? `?t=${e.startSec}` : ''}`;
    default:
      return null;
  }
}

/** Картинка-превью видео (только YouTube отдаёт её без ключа API). */
export function embedThumbnailUrl(e: {
  provider: EmbedProvider;
  externalId: string | null;
}): string | null {
  return e.provider === 'youtube' && e.externalId
    ? `https://i.ytimg.com/vi/${e.externalId}/hqdefault.jpg`
    : null;
}

/** Ссылка в посте: автор присылает адрес и, по желанию, подпись. */
export const embedInputSchema = z.object({
  url: z.string().trim().min(1).max(2000),
  /** Подпись к ссылке или видео; для обычной ссылки показывается вместо адреса. */
  title: z.string().trim().max(200).optional(),
});
export type EmbedInput = z.infer<typeof embedInputSchema>;

/** Ссылка в ответе API. Закрытый пост приходит без ссылок (только их число). */
export const embedViewSchema = z.object({
  id: z.string(),
  provider: embedProviderSchema,
  url: z.string(),
  externalId: z.string().nullable(),
  startSec: z.number().nullable(),
  title: z.string(),
  /** Адрес для <iframe> (null у обычной ссылки). */
  playerUrl: z.string().nullable(),
  thumbnailUrl: z.string().nullable(),
});
export type EmbedView = z.infer<typeof embedViewSchema>;

export const isVideoEmbed = (e: { provider: EmbedProvider }) =>
  e.provider !== 'link';
