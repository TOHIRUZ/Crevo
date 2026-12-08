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
 * crevo.uz/sitemap.xml: главная, «Смотреть», страницы авторов и опубликованные посты
 * (закрытые тоже: на их странице видны заголовок, тизер и обложка). Обновляется раз в час.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const data = await getSitemapData();
  return [
    entry('/', { changeFrequency: 'weekly', priority: 1 }),
    entry('/browse', { changeFrequency: 'hourly', priority: 0.8 }),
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
  ];
}
