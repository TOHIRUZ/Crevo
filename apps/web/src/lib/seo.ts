import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import {
  LANGS,
  NUMBER_LOCALE,
  type CourseDetail,
  type Lang,
  type PostView,
  translate,
} from '@crevo/shared';

/**
 * Поисковая оптимизация: адреса страниц, canonical/hreflang, Open Graph и данные для
 * мета-тегов. Только серверный код: данные берём у API как гость, поэтому в превью
 * попадает лишь то, что видно без подписки (заголовок, тизер, обложка).
 */

/** Главный адрес сайта: www.crevo.uz перенаправляется сюда (src/proxy.ts). */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://crevo.uz'
).replace(/\/$/, '');
export const SITE_HOST = new URL(SITE_URL).host;

const API_URL = (
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000'
).replace(/\/$/, '');

/** Русская версия без префикса (/@anna), узбекская с префиксом (/uz/@anna). */
export function localizedPath(path: string, lang: Lang): string {
  if (lang === 'ru') return path;
  return path === '/' ? '/uz' : `/uz${path}`;
}

export const absoluteUrl = (path: string) =>
  `${SITE_URL}${path === '/' ? '' : path}`;

/** canonical на версию этого языка и hreflang на обе (x-default = русская). */
export function alternates(path: string, lang: Lang): Metadata['alternates'] {
  return {
    canonical: localizedPath(path, lang),
    languages: {
      ...Object.fromEntries(LANGS.map((l) => [l, localizedPath(path, l)])),
      'x-default': path,
    },
  };
}

const OG_LOCALE: Record<Lang, string> = { ru: 'ru_RU', uz: 'uz_UZ' };

/** Картинка для соцсетей по умолчанию (public/og.jpg, 1200×630). */
export const DEFAULT_OG_IMAGE = {
  url: '/og.jpg',
  width: 1200,
  height: 630,
  alt: 'Crevo',
};

/** Полный набор мета-тегов публичной страницы. */
export function pageMeta(opts: {
  lang: Lang;
  path: string;
  title: string;
  description: string;
  image?: string | null;
  type?: 'website' | 'profile' | 'article' | 'video.other';
  /** Дата публикации (для type: 'article'). */
  publishedTime?: string;
}): Metadata {
  const { lang, path, title, description } = opts;
  const images = opts.image ? [{ url: opts.image }] : [DEFAULT_OG_IMAGE];
  return {
    title,
    description,
    alternates: alternates(path, lang),
    openGraph: {
      type: opts.type ?? 'website',
      siteName: 'Crevo',
      url: localizedPath(path, lang),
      title,
      description,
      locale: OG_LOCALE[lang],
      alternateLocale: LANGS.filter((l) => l !== lang).map((l) => OG_LOCALE[l]),
      images,
      ...(opts.type === 'article' && opts.publishedTime
        ? { publishedTime: opts.publishedTime }
        : {}),
    } as Metadata['openGraph'],
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: images.map((i) => i.url),
    },
  };
}

/** Закрытые и служебные страницы (кабинет, студия, оплата): не индексировать. */
export const NOINDEX: Metadata['robots'] = { index: false, follow: false };

/** Текст для meta description: одна строка, не длиннее ~160 символов. */
export function snippet(text: string | null | undefined, max = 160): string {
  const s = (text ?? '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '')}…`;
}

export function formatSumText(lang: Lang, tiyin: number): string {
  const n = new Intl.NumberFormat(NUMBER_LOCALE[lang])
    .format(tiyin / 100)
    .replace(/ /g, ' ');
  return translate(lang, '{0} сум', n);
}

// Данные из API (как гость, с кэшем на несколько минут)

export type SeoCreator = {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  subscriberCount: number;
  tiers: { priceMonthlyTiyin: number }[];
};

export type SeoPost = PostView & {
  creator: {
    id: string;
    handle: string;
    displayName: string;
    avatarUrl: string | null;
  };
};

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      headers: { Accept: 'application/json' },
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export async function getCreatorSeo(handle: string) {
  'use cache';
  cacheLife('minutes');
  return getJson<SeoCreator>(`/creators/${encodeURIComponent(handle)}`);
}

export async function getCourseSeo(id: string) {
  'use cache';
  cacheLife('minutes');
  return getJson<CourseDetail>(`/courses/${encodeURIComponent(id)}`);
}

export async function getPostSeo(id: string) {
  'use cache';
  cacheLife('minutes');
  return getJson<SeoPost>(`/posts/${encodeURIComponent(id)}`);
}

export type SitemapData = {
  creators: { handle: string; updatedAt: string }[];
  posts: { id: string; updatedAt: string }[];
};

export async function getSitemapData() {
  'use cache';
  const data = await getJson<SitemapData>('/seo/sitemap');
  // API недоступно (например, обновляется одновременно с сайтом): пустой список
  // не держим час, а пробуем снова через минуту.
  if (data) cacheLife('hours');
  else cacheLife('minutes');
  return data;
}

/** Ручка страницы из сегмента: может прийти в URL-кодировке и с @ в начале. */
export const normalizeHandle = (raw: string) =>
  decodeURIComponent(raw).replace(/^@/, '').toLowerCase();

/** Картинка поста для превью: обложка (или аватар автора) по постоянному адресу. */
export const postImagePath = (id: string) => `/og/p/${encodeURIComponent(id)}`;

/** Ссылки на медиа в API бывают относительными (локальное хранилище). */
export function absoluteMediaUrl(url: string | null | undefined) {
  if (!url) return null;
  try {
    return new URL(url, API_URL).toString();
  } catch {
    return null;
  }
}

/** Автор в подборке «Популярные авторы» на главной (GET /creators). */
export type HomeCreator = {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  subscriberCount: number;
  postCount: number;
  minPriceTiyin: number | null;
};

export type HomeData = { creators: HomeCreator[]; posts: SeoPost[] };

/**
 * Данные главной: популярные авторы и новые публикации, как их видит гость. Отдаются
 * в HTML сразу, поэтому видны поисковикам и не ждут загрузки скриптов.
 */
export async function getHomeData(): Promise<HomeData> {
  'use cache';
  cacheLife('minutes');
  const [creators, posts] = await Promise.all([
    getJson<{ items: HomeCreator[] }>('/creators?limit=12'),
    getJson<{ items: SeoPost[] }>('/explore?limit=8'),
  ]);
  return { creators: creators?.items ?? [], posts: posts?.items ?? [] };
}
