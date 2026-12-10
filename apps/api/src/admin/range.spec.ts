import { buckets, makeRange, parseRange, previousRange } from './range.js';
import { clientFromHeaders } from '../activity/client.js';
import { normalizeRegion } from '../activity/geo.service.js';

describe('период аналитики', () => {
  it('по умолчанию 30 дней по Ташкенту, включая сегодня', () => {
    // 20:30 UTC = 01:30 следующего дня в Ташкенте.
    const r = parseRange({}, new Date('2026-12-09T20:30:00Z'));
    expect(r).toMatchObject({ from: '2026-11-11', to: '2026-12-10', days: 30, granularity: 'day' });
    expect(r.start.toISOString()).toBe('2026-11-10T19:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-12-10T19:00:00.000Z');
  });

  it('будущее режется до сегодня, длинный период по неделям и месяцам', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    expect(parseRange({ from: '2026-12-01', to: '2027-01-01' }, now).to).toBe('2026-12-10');
    expect(makeRange('2026-01-01', '2026-12-31').granularity).toBe('week');
    expect(makeRange('2025-01-01', '2026-12-31').granularity).toBe('month');
    expect(parseRange({ from: '2020-01-01', to: '2026-12-10' }, now).days).toBe(731);
  });

  it('корзины недель с понедельника и предыдущий период', () => {
    const r = makeRange('2026-12-02', '2026-12-15'); // среда .. вторник
    expect(buckets({ ...r, granularity: 'week' })).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    expect(buckets({ ...r, granularity: 'month' })).toEqual(['2026-12-01']);
    expect(previousRange(r)).toMatchObject({ from: '2026-11-18', to: '2026-12-01' });
  });
});

describe('платформа и регион', () => {
  it('заголовок клиента важнее User-Agent', () => {
    expect(clientFromHeaders('ios', 'okhttp/4')).toBe('ios');
    expect(clientFromHeaders(undefined, 'okhttp/4.9')).toBe('android');
    expect(clientFromHeaders(undefined, 'Crevo/1 CFNetwork/1490 Darwin/23')).toBe('ios');
    expect(clientFromHeaders(undefined, 'Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0)')).toBe('tv');
    expect(clientFromHeaders(undefined, 'Mozilla/5.0 (Windows NT 10.0)')).toBe('web');
    expect(clientFromHeaders('hacker', undefined)).toBe('other');
  });

  it('регионы Узбекистана по-русски', () => {
    expect(normalizeRegion('UZ', 'Toshkent Shahri')).toBe('Ташкент');
    expect(normalizeRegion('UZ', 'Samarqand Region')).toBe('Самарканд');
    expect(normalizeRegion('UZ', "Farg‘ona")).toBe('Фергана');
    expect(normalizeRegion('KZ', 'Almaty')).toBe('Almaty');
    expect(normalizeRegion('UZ', null)).toBeNull();
  });
});
