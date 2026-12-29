// Разбор и сборка писем: адреса, темы, заголовки переписки, текст.

export interface Address {
  email: string;
  name: string | null;
}

/** Постгрес не хранит нулевой байт в тексте. */
export const clean = (s: string | null | undefined) =>
  (s ?? '').replaceAll('\0', '');

/** «Анна <anna@mail.uz>» -> имя и адрес. Адрес в нижнем регистре. */
export function parseAddress(raw: string): Address {
  const s = clean(raw).trim();
  const m = /^(.*)<([^<>]+)>\s*$/s.exec(s);
  const email = (m ? m[2] : s).trim().toLowerCase();
  const name = m?.[1]
    .trim()
    .replace(/^"(.*)"$/s, '$1')
    .replace(/\\(.)/g, '$1')
    .trim();
  return { email, name: name || null };
}

/** Значение заголовка без учёта регистра имени. */
export function header(
  headers: Record<string, unknown> | null | undefined,
  name: string,
) {
  for (const [k, v] of Object.entries(headers ?? {})) {
    if (k.toLowerCase() !== name) continue;
    if (typeof v === 'string') return v;
    if (Array.isArray(v))
      return v.filter((x) => typeof x === 'string').join(' ');
  }
  return undefined;
}

/** Все Message-ID из заголовков In-Reply-To и References. */
export function messageIds(...values: (string | undefined)[]) {
  return [
    ...new Set(values.flatMap((v) => (v ?? '').match(/<[^<>\s]+>/g) ?? [])),
  ];
}

const REPLY_PREFIX = /^\s*(re|fwd?|ответ|отв)\s*(\[\d+\])?\s*:\s*/i;

export const isReplySubject = (s: string) => REPLY_PREFIX.test(s);

/** Тема без «Re:», чтобы сравнивать письма одной переписки. */
export function baseSubject(s: string) {
  let out = s.trim();
  while (REPLY_PREFIX.test(out)) out = out.replace(REPLY_PREFIX, '');
  return out.replace(/\s+/g, ' ').trim();
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  nbsp: ' ',
};

/** Простой текст из HTML для превью и поиска. На странице HTML показывается отдельно, в песочнице. */
export function htmlToText(html: string) {
  return html
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d{1,6});/g, (_, n: string) => {
      const code = Number(n);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&(amp|lt|gt|quot|nbsp);/g, (_, n: string) => ENTITIES[n])
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Начало письма для списка: без цитаты предыдущих писем. */
export function preview(text: string) {
  return text
    .split('\n')
    .filter((l) => !l.trimStart().startsWith('>'))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

const escapeHtml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export function textToHtml(text: string) {
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;white-space:pre-wrap">${escapeHtml(text)}</div>`;
}
