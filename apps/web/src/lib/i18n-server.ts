import type { Metadata } from 'next';
import { DEFAULT_LANG, isLang, type Lang, translate } from '@crevo/shared';

/** Язык из параметра сегмента [lang]; неизвестное значение -> русский. */
export async function langFrom(
  params: Promise<{ lang: string }>,
): Promise<Lang> {
  const { lang } = await params;
  return isLang(lang) ? lang : DEFAULT_LANG;
}

/** generateMetadata для страницы с переведённым заголовком «<текст> · Crevo». */
export function titled(text: string) {
  return async function generateMetadata({
    params,
  }: {
    params: Promise<{ lang: string }>;
  }): Promise<Metadata> {
    return { title: `${translate(await langFrom(params), text)} · Crevo` };
  };
}
