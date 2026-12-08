/** Пускаем только внутренние пути, чтобы ?next= нельзя было увести на чужой сайт. */
export function safeNext(next: string | null, fallback: string): string {
  return next && next.startsWith('/') && !next.startsWith('//')
    ? next
    : fallback;
}
