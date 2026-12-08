import type { Metadata } from 'next';
import { DEFAULT_LANG, isLang, type Lang, translate } from '@crevo/shared';
import { NOINDEX } from './seo';

/** Язык из параметра сегмента [lang]; неизвестное значение -> русский. */
export async function langFrom(
  params: Promise<{ lang: string }>,
): Promise<Lang> {
  const { lang } = await params;
  return isLang(lang) ? lang : DEFAULT_LANG;
}

/**
 * generateMetadata для служебной страницы (вход, кабинет, студия, оплата) с переведённым
 * заголовком «<текст> · Crevo». Такие страницы закрыты от индексации; публичные страницы
 * (главная, /browse, автор, пост) задают мета-теги через pageMeta из lib/seo.
 */
export function titled(text: string) {
  return async function generateMetadata({
    params,
  }: {
    params: Promise<{ lang: string }>;
  }): Promise<Metadata> {
    return {
      title: `${translate(await langFrom(params), text)} · Crevo`,
      robots: NOINDEX,
    };
  };
}
