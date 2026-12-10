// Диапазон дат для аналитики платформы: дни по Ташкенту (UTC+5, без перехода на летнее время).
import { ADMIN_MAX_RANGE_DAYS, type Granularity } from '@crevo/shared';
import { badRequest } from '../common/errors.js';

export const TZ = 'Asia/Tashkent';
const TZ_OFFSET_MS = 5 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD ташкентского дня, в котором находится момент d. */
export const dayKey = (d: Date) =>
  new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);

/** Момент начала ташкентского дня YYYY-MM-DD. */
export const dayStartUtc = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - TZ_OFFSET_MS);

export const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS)
    .toISOString()
    .slice(0, 10);

/** Колонка DATE (ActivityDay.day): полночь UTC этого дня. */
export const dateCol = (day: string) => new Date(`${day}T00:00:00Z`);

export interface Range {
  from: string;
  to: string;
  days: number;
  /** [start, end) в UTC. */
  start: Date;
  end: Date;
  granularity: Granularity;
}

export function granularityFor(days: number): Granularity {
  if (days <= 92) return 'day';
  if (days <= 400) return 'week';
  return 'month';
}

export function makeRange(from: string, to: string): Range {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
  return {
    from,
    to,
    days,
    start: dayStartUtc(from),
    end: dayStartUtc(addDays(to, 1)),
    granularity: granularityFor(days),
  };
}

/** Период из запроса: по умолчанию последние 30 дней, включая сегодня. «to» в будущем режем до сегодня. */
export function parseRange(
  q: { from?: string; to?: string },
  now = new Date(),
): Range {
  const today = dayKey(now);
  let to = q.to && q.to < today ? q.to : today;
  let from = q.from ?? addDays(to, -29);
  if (Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to)))
    throw badRequest('validation_error', 'date');
  if (from > to) [from, to] = [to, from];
  const r = makeRange(from, to);
  if (r.days > ADMIN_MAX_RANGE_DAYS)
    return makeRange(addDays(to, -(ADMIN_MAX_RANGE_DAYS - 1)), to);
  return r;
}

/** Предыдущий период той же длины, вплотную перед текущим. */
export const previousRange = (r: Range) =>
  makeRange(addDays(r.from, -r.days), addDays(r.from, -1));

/** Начала корзин (дней, недель с понедельника, месяцев) в периоде, в порядке возрастания. */
export function buckets(r: Range): string[] {
  const out: string[] = [];
  const first = bucketOf(r.from, r.granularity);
  for (let d = first; d <= r.to; ) {
    out.push(d);
    if (r.granularity === 'day') d = addDays(d, 1);
    else if (r.granularity === 'week') d = addDays(d, 7);
    else {
      const [y, m] = d.split('-').map(Number);
      d = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    }
  }
  return out;
}

export function bucketOf(day: string, g: Granularity): string {
  if (g === 'day') return day;
  if (g === 'month') return `${day.slice(0, 7)}-01`;
  const wd = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = понедельник
  return addDays(day, -wd);
}
