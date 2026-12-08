import { uz } from './i18n-uz.js';

/**
 * Языки интерфейса. Тексты в коде пишутся по-русски и служат ключами словаря:
 * t('Подписаться') на узбекском берёт перевод из i18n-uz.ts, а если его нет, показывает русский.
 * Подстановки: t('Продолжаем с {0}', time).
 */
export const LANGS = ['ru', 'uz'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'ru';

export const isLang = (x: unknown): x is Lang =>
  typeof x === 'string' && (LANGS as readonly string[]).includes(x);

/** Названия языков для переключателя: каждое на своём языке. */
export const LANG_NAMES: Record<Lang, string> = {
  ru: 'Русский',
  uz: "O'zbekcha",
};

/** Локаль для дат и чисел (Intl). */
export const INTL_LOCALE: Record<Lang, string> = {
  ru: 'ru-RU',
  uz: 'uz-Latn-UZ',
};

export type Translate = (text: string, ...args: unknown[]) => string;

export function translate(
  lang: Lang,
  text: string,
  ...args: unknown[]
): string {
  const s = lang === 'uz' ? (uz[text] ?? text) : text;
  return args.length
    ? s.replace(/\{(\d+)\}/g, (_, i: string) => String(args[Number(i)] ?? ''))
    : s;
}

export const translator =
  (lang: Lang): Translate =>
  (text, ...args) =>
    translate(lang, text, ...args);
