import { describe, expect, it } from 'vitest';
import {
  isDaytime,
  reminderFor,
  type SubscriptionForReminder,
} from './reminders.js';

const now = new Date('2026-12-22T10:00:00Z');
const inDays = (d: number) => new Date(now.getTime() + d * 86_400_000);
const sub = (x: Partial<SubscriptionForReminder>): SubscriptionForReminder => ({
  status: 'active',
  currentPeriodEnd: inDays(1),
  trialEndsAt: null,
  canceledAt: null,
  endedAt: null,
  hasCard: true,
  ...x,
});
const kind = (x: Partial<SubscriptionForReminder>) =>
  reminderFor(sub(x), now)?.kind ?? null;

describe('reminderFor', () => {
  it('обычное продление с картой не тревожит', () => {
    expect(kind({})).toBeNull();
  });

  it('отменённая: за 3 дня, но не в первые сутки после отмены', () => {
    const canceled = { status: 'canceled' as const };
    expect(kind({ ...canceled, currentPeriodEnd: inDays(4) })).toBeNull();
    expect(kind({ ...canceled, currentPeriodEnd: inDays(3) })).toBe('ending');
    expect(kind({ ...canceled, canceledAt: inDays(-0.5) })).toBeNull();
    expect(kind({ ...canceled, canceledAt: inDays(-1) })).toBe('ending');
    expect(kind({ ...canceled, currentPeriodEnd: inDays(-0.1) })).toBeNull();
  });

  it('пробный за 2 дня; без карты важнее сказать про карту', () => {
    expect(kind({ trialEndsAt: inDays(1) })).toBe('trial_ending');
    expect(
      kind({ trialEndsAt: inDays(2.5), currentPeriodEnd: inDays(2.5) }),
    ).toBeNull();
    expect(kind({ trialEndsAt: inDays(1), hasCard: false })).toBe('no_card');
  });

  it('оплата не прошла: сразу и в последний день, пока открыт доступ', () => {
    const pastDue = { status: 'past_due' as const };
    const first = reminderFor(
      sub({ ...pastDue, currentPeriodEnd: inDays(-1) }),
      now,
    );
    expect(first).toEqual({ kind: 'payment_failed', until: inDays(2) });
    expect(kind({ ...pastDue, currentPeriodEnd: inDays(-2) })).toBe(
      'last_chance',
    );
    expect(kind({ ...pastDue, currentPeriodEnd: inDays(-3) })).toBeNull();
  });

  it('закончилась: сразу, потом через неделю про новые посты', () => {
    const at = (d: number) => kind({ status: 'expired', endedAt: inDays(-d) });
    expect(at(1)).toBe('ended');
    expect(at(5)).toBeNull();
    expect(at(7)).toBe('new_posts');
    expect(at(15)).toBeNull();
    expect(kind({ status: 'expired' })).toBeNull();
  });
});

it('isDaytime: с 9 до 21 по Ташкенту', () => {
  const at = (h: string) => isDaytime(new Date(`2026-12-22T${h}:00Z`));
  expect([at('03:59'), at('04:00'), at('15:59'), at('16:00')]).toEqual([
    false,
    true,
    true,
    false,
  ]);
});
