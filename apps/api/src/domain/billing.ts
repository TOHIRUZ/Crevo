// Расчёт месячных периодов подписки.

/**
 * Прибавляет календарный месяц. Если в следующем месяце нет такого дня
 * (31 января -> февраль), берём последний день месяца, как это делают платёжные системы.
 */
export function addMonth(date: Date): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const lastDay = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

export function nextPeriod(currentEnd: Date): { start: Date; end: Date } {
  return { start: currentEnd, end: addMonth(currentEnd) };
}
