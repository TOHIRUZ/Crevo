import type { MetadataRoute } from 'next';
import { LANGS } from '@crevo/shared';
import { absoluteUrl, getSitemapData, localizedPath } from '../lib/seo';

/** Адрес в sitemap с языковыми версиями (hreflang): /path и /uz/path. */
function entry(
  path: string,
  extra: Omit<MetadataRoute.Sitemap[number], 'url'> = {},
): MetadataRoute.Sitemap[number] {
  return {
    url: absoluteUrl(path),
    alternates: {
      languages: Object.fromEntries(
        LANGS.map((l) => [l, absoluteUrl(localizedPath(path, l))]),
      ),
    },
    ...extra,
  };
}

/**
 * crevo.uz/sitemap.xml: главная, «Смотреть», курсы, эфиры, страницы авторов и
 * опубликованные посты (закрытые тоже: на их странице видны заголовок, тизер и
 * обложка), страницы курсов, открытые всем уроки, анонсы и идущие эфиры.
 * Обновляется раз в час.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await getSitemapData();
  return [
    entry('/', { changeFrequency: 'weekly', priority: 1 }),
    entry('/browse', { changeFrequency: 'hourly', priority: 0.8 }),
    entry('/courses', { changeFrequency: 'daily', priority: 0.8 }),
    entry('/live', { changeFrequency: 'hourly', priority: 0.6 }),
    ...(data?.creators ?? []).map((c) =>
      entry(`/@${c.handle}`, {
        lastModified: c.updatedAt,
        changeFrequency: 'daily',
        priority: 0.7,
      }),
    ),
    ...(data?.posts ?? []).map((p) =>
      entry(`/p/${p.id}`, { lastModified: p.updatedAt, priority: 0.6 }),
    ),
    ...(data?.courses ?? []).map((c) =>
      entry(`/course/${c.id}`, {
        lastModified: c.updatedAt,
        changeFrequency: 'weekly',
        priority: 0.7,
      }),
    ),
    ...(data?.lessons ?? []).map((l) =>
      entry(`/lesson/${l.id}`, { lastModified: l.updatedAt, priority: 0.5 }),
    ),
    ...(data?.lives ?? []).map((l) =>
      entry(`/live/${l.id}`, {
        lastModified: l.updatedAt,
        changeFrequency: 'hourly',
        priority: 0.6,
      }),
    ),
  ];
}
