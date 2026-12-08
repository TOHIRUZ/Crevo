import { type NextRequest, NextResponse } from 'next/server';

const LANGS = ['ru', 'uz'];
const COOKIE = 'crevo.lang';

/**
 * Язык интерфейса без смены адресов: /feed остаётся /feed, а внутри страница берётся
 * из /ru/feed или /uz/feed. Язык: cookie crevo.lang (переключатель на сайте), иначе
 * узбекский для браузеров с первым языком uz, иначе русский.
 * Заодно crevo.uz/@handle -> страница автора /c/handle.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split('/')[1];
  if (LANGS.includes(first)) return NextResponse.next();

  const url = request.nextUrl.clone();
  const rest = pathname.startsWith('/@')
    ? `/c/${pathname.slice(2)}`
    : pathname === '/'
      ? ''
      : pathname;
  url.pathname = `/${pickLang(request)}${rest}`;
  return NextResponse.rewrite(url);
}

function pickLang(request: NextRequest) {
  const saved = request.cookies.get(COOKIE)?.value;
  if (saved && LANGS.includes(saved)) return saved;
  const accept = request.headers.get('accept-language') ?? '';
  return /^uz\b/i.test(accept.trim()) ? 'uz' : 'ru';
}

export const config = {
  // Всё, кроме служебных файлов Next и статики с расширением.
  matcher: ['/((?!_next/|favicon\\.ico|.*\\.[a-zA-Z0-9]+$).*)'],
};
