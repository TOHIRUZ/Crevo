import { uz as uzBase } from './i18n-uz.js';
import { uzPostContent } from './i18n-uz-post-content.js';
import { uzMail } from './i18n-uz-mail.js';
import { uzMessages } from './i18n-uz-messages.js';
import { uzRetention } from './i18n-uz-retention.js';

// Основной словарь важнее: в нём уже проверенные переводы.
const uz = { ...uzMail, ...uzMessages, ...uzRetention, ...uzPostContent, ...uzBase };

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

/**
 * Локаль Intl для чисел. В узбекском разряды тоже делятся пробелом, а дробь запятой, как в русском,
 * поэтому берём ru-RU: данных uz нет во многих браузерах (Chromium печатает «1,971,000»).
 * Даты форматирует formatDate.
 */
export const NUMBER_LOCALE: Record<Lang, string> = {
  ru: 'ru-RU',
  uz: 'ru-RU',
};

const UZ_MONTHS = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
];
const UZ_MONTHS_SHORT = [
  'yan',
  'fev',
  'mar',
  'apr',
  'may',
  'iyn',
  'iyl',
  'avg',
  'sen',
  'okt',
  'noy',
  'dek',
];
const UZ_WEEKDAYS = [
  'yakshanba',
  'dushanba',
  'seshanba',
  'chorshanba',
  'payshanba',
  'juma',
  'shanba',
];

export type DateFormat = Pick<
  Intl.DateTimeFormatOptions,
  'weekday' | 'day' | 'month' | 'year' | 'hour' | 'minute' | 'timeZone'
>;

/** Только дата цифрами: 08.12.2026. */
export const NUMERIC_DATE: DateFormat = {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
};

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Дата на языке интерфейса. Русский через Intl; узбекский собираем сами по правилам CLDR
 * («8-dekabr», «8-dekabr, 2026», «dekabr, 2026», «8-dekabr, 14:05»), потому что данных uz
 * нет в части браузеров. Поддерживаются только поля DateFormat; timeZone: только 'UTC' или местное.
 */
export function formatDate(
  lang: Lang,
  date: Date,
  f: DateFormat = NUMERIC_DATE,
): string {
  if (lang !== 'uz') return date.toLocaleString(NUMBER_LOCALE.ru, f);
  const utc = f.timeZone === 'UTC';
  const y = utc ? date.getUTCFullYear() : date.getFullYear();
  const m = utc ? date.getUTCMonth() : date.getMonth();
  const d = utc ? date.getUTCDate() : date.getDate();
  const wd = utc ? date.getUTCDay() : date.getDay();
  const hh = utc ? date.getUTCHours() : date.getHours();
  const mm = utc ? date.getUTCMinutes() : date.getMinutes();

  let out: string;
  if (f.month === 'numeric' || f.month === '2-digit') {
    out = [f.day && pad(d), pad(m + 1), f.year && y].filter(Boolean).join('.');
  } else if (f.month) {
    const name = f.month === 'long' ? UZ_MONTHS[m] : UZ_MONTHS_SHORT[m];
    out = f.day ? `${d}-${name}` : name;
    if (f.year) out += `, ${y}`;
  } else {
    out = f.day ? String(d) : '';
  }
  if (f.weekday) out = out ? `${UZ_WEEKDAYS[wd]}, ${out}` : UZ_WEEKDAYS[wd];
  if (f.hour)
    out = out ? `${out}, ${pad(hh)}:${pad(mm)}` : `${pad(hh)}:${pad(mm)}`;
  return out;
}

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
