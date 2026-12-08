'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import {
  DEFAULT_LANG,
  NUMBER_LOCALE,
  type DateFormat,
  formatDate,
  type Lang,
  type Translate,
  translate,
  translator,
} from '@crevo/shared';

/** Язык страницы приходит из сегмента [lang] (его выбирает proxy по cookie). */
const LangContext = createContext<Lang>(DEFAULT_LANG);

/**
 * Язык для вспомогательных функций вне компонентов (даты, «3 дня назад», тексты ошибок).
 * Их результат зависит от данных, которые грузятся в браузере, поэтому хватает значения на клиенте.
 */
let current: Lang = DEFAULT_LANG;
export const t: Translate = (text, ...args) =>
  translate(current, text, ...args);
/** Локаль Intl для чисел (тысячи через пробел). Даты: fmtDate. */
export const intlLocale = () => NUMBER_LOCALE[current];
/** Дата на языке интерфейса: fmtDate(date, { day: 'numeric', month: 'long' }). */
export const fmtDate = (date: Date | string, f?: DateFormat) =>
  formatDate(current, typeof date === 'string' ? new Date(date) : date, f);
/** Язык на странице один и меняется только перезагрузкой, поэтому запись при рендере безопасна. */
function setCurrentLang(lang: Lang) {
  current = lang;
}

export function LangProvider({
  lang,
  children,
}: {
  lang: Lang;
  children: ReactNode;
}) {
  setCurrentLang(lang);
  return <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);

/** Перевод в компонентах: const t = useT(); t('Подписаться'), t('Продолжаем с {0}', time). */
export function useT(): Translate {
  const lang = useLang();
  return useMemo(() => translator(lang), [lang]);
}

export const LANG_COOKIE = 'crevo.lang';

/** Сменить язык: запоминаем в cookie на год и перезагружаем страницу. */
export function switchLang(lang: Lang) {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  window.location.reload();
}
