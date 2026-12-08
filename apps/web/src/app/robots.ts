import type { MetadataRoute } from 'next';
import { SITE_URL } from '../lib/seo';

/**
 * crevo.uz/robots.txt. Закрыты личные и служебные разделы (кабинет, студия, оплата,
 * вход на ТВ). Страницы автора, посты, главная и «Смотреть» открыты.
 * Копии сайта на других адресах (crevo.up.railway.app) закрывает заголовок
 * X-Robots-Tag из src/proxy.ts, а www.crevo.uz перенаправляется на crevo.uz.
 */
const PRIVATE = [
  '/account',
  '/admin',
  '/studio',
  '/creator/new',
  '/login',
  '/signup',
  '/tv',
  '/feed',
  '/history',
  '/continue',
  '/watch-later',
  '/new',
  '/subscribe/',
  '/buy/',
  '/donate/',
  '/og/',
];

export default function robots(): MetadataRoute.Robots {
  // /ru/... это внутренняя копия русских адресов без префикса: её не обходим.
  const disallow = [...PRIVATE.flatMap((p) => [p, `/uz${p}`]), '/ru/'];
  return {
    rules: [{ userAgent: '*', allow: '/', disallow }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
