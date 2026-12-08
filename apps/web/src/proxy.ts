import { type NextRequest, NextResponse } from 'next/server';

const LANGS = ['ru', 'uz'];
const COOKIE = 'crevo.lang';
const YEAR = 60 * 60 * 24 * 365;

/** Главный адрес сайта (как в lib/seo.ts; proxy не тянет серверные модули). */
const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://crevo.uz'
).replace(/\/$/, '');
const SITE_HOST = new URL(SITE_URL).host;

/**
 * Язык интерфейса без смены адресов: /feed остаётся /feed, а внутри страница берётся
 * из /ru/feed или /uz/feed. Язык: cookie crevo.lang (переключатель на сайте), иначе
 * узбекский для браузеров с первым языком uz, иначе русский.
 * Для поисковиков у узбекской версии есть свой адрес /uz/...: открытие такого адреса
 * запоминает узбекский язык в cookie.
 * Заодно crevo.uz/@handle -> страница автора /c/handle,
 * www.crevo.uz -> crevo.uz (один адрес сайта для поиска),
 * копия на технических адресах Railway (*.up.railway.app) закрыта от индексации.
 */
export function proxy(request: NextRequest) {
  const host = (
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();

  if (host === `www.${SITE_HOST}`) {
    const { pathname, search } = request.nextUrl;
    return NextResponse.redirect(`${SITE_URL}${pathname}${search}`, 301);
  }

  const res = route(request);
  if (host.endsWith('.up.railway.app')) {
    res.headers.set('X-Robots-Tag', 'noindex');
  }
  return res;
}

function route(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split('/')[1];
  const explicit = LANGS.includes(first) ? first : null;
  const lang = explicit ?? pickLang(request);
  const rest = explicit ? pathname.slice(first.length + 1) : pathname;

  const url = request.nextUrl.clone();
  url.pathname = `/${lang}${
    rest.startsWith('/@') ? `/c/${rest.slice(2)}` : rest === '/' ? '' : rest
  }`;
  const res =
    url.pathname === pathname ? NextResponse.next() : NextResponse.rewrite(url);
  if (explicit && request.cookies.get(COOKIE)?.value !== explicit) {
    res.cookies.set(COOKIE, explicit, {
      path: '/',
      maxAge: YEAR,
      sameSite: 'lax',
    });
  }
  return res;
}

function pickLang(request: NextRequest) {
  const saved = request.cookies.get(COOKIE)?.value;
  if (saved && LANGS.includes(saved)) return saved;
  const accept = request.headers.get('accept-language') ?? '';
  return /^uz\b/i.test(accept.trim()) ? 'uz' : 'ru';
}

export const config = {
  // Всё, кроме служебных файлов Next, картинок для превью /og/... и статики с расширением.
  matcher: ['/((?!_next/|og/|favicon\\.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};
