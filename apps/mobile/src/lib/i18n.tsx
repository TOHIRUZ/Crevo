import * as SecureStore from 'expo-secure-store';
import { getLocales } from 'expo-localization';
import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';
import {
  DEFAULT_LANG,
  NUMBER_LOCALE,
  type DateFormat,
  formatDate,
  isLang,
  type Lang,
  type Translate,
  translate,
} from '@crevo/shared';

/**
 * Язык интерфейса приложения. Тексты в коде по-русски, они же ключи словаря (@crevo/shared i18n-uz).
 * t() работает и вне компонентов; при смене языка дерево экранов перерисовывается целиком.
 */
let current: Lang = DEFAULT_LANG;
export const t: Translate = (text, ...args) =>
  translate(current, text, ...args);
/** Локаль Intl для чисел (тысячи через пробел). Даты: fmtDate. */
export const intlLocale = () => NUMBER_LOCALE[current];
/** Дата на языке интерфейса: fmtDate(date, { day: 'numeric', month: 'long' }). */
export const fmtDate = (date: Date | string, f?: DateFormat) =>
  formatDate(current, typeof date === 'string' ? new Date(date) : date, f);
export const currentLang = () => current;

const KEY = 'crevo.lang';
const web = Platform.OS === 'web';

async function loadSaved(): Promise<Lang | null> {
  const v = web
    ? (globalThis.localStorage?.getItem(KEY) ?? null)
    : await SecureStore.getItemAsync(KEY);
  return isLang(v) ? v : null;
}

/** Первый запуск: язык телефона, если он узбекский, иначе русский. */
function deviceLang(): Lang {
  const code = getLocales()[0]?.languageCode;
  return code === 'uz' ? 'uz' : DEFAULT_LANG;
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({
  lang: DEFAULT_LANG,
  setLang: () => undefined,
});

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<Lang | null>(null);

  useEffect(() => {
    void loadSaved()
      .catch(() => null)
      .then((saved) => {
        current = saved ?? deviceLang();
        setState(current);
      });
  }, []);

  const setLang = useCallback((l: Lang) => {
    current = l;
    setState(l);
    if (web) globalThis.localStorage?.setItem(KEY, l);
    else void SecureStore.setItemAsync(KEY, l);
  }, []);

  if (!lang) return null;
  // key: при смене языка экраны создаются заново и берут новые тексты.
  return (
    <Ctx.Provider value={{ lang, setLang }}>
      <Fragment key={lang}>{children}</Fragment>
    </Ctx.Provider>
  );
}

export const useLang = () => useContext(Ctx);
