// Какое напоминание о подписке сейчас уместно. Чистые функции без БД.
import { accessUntil, type SubscriptionStatus } from '@crevo/shared';
import { DAY_MS, PAST_DUE_GRACE_DAYS } from '../domain/access.js';
import type { SubscriptionReminderKind } from '../generated/prisma/client.js';

/** За сколько дней предупреждаем об окончании подписки и о продлении без карты. */
export const ENDING_DAYS = 3;
/** За сколько дней предупреждаем о конце пробного периода. */
export const TRIAL_DAYS = 2;
/** Отменил сам: не напоминаем в первые сутки, человек и так помнит. */
const QUIET_AFTER_CANCEL_MS = DAY_MS;
/** Пуш «подписка закончилась» имеет смысл только сразу. */
export const ENDED_FRESH_DAYS = 2;
/** Пуш о новых постах: через неделю после ухода, но не позже двух. */
export const NEW_POSTS_FROM_DAYS = 7;
export const NEW_POSTS_TO_DAYS = 14;

export interface SubscriptionForReminder {
  status: SubscriptionStatus;
  currentPeriodEnd: Date;
  trialEndsAt: Date | null;
  canceledAt: Date | null;
  endedAt: Date | null;
  /** Есть действующая карта для продления. */
  hasCard: boolean;
}

/** kind: что напомнить; until: дата для текста (конец доступа или первое списание). */
export function reminderFor(
  sub: SubscriptionForReminder,
  now: Date,
): { kind: SubscriptionReminderKind; until: Date } | null {
  const end = sub.currentPeriodEnd;
  const left = end.getTime() - now.getTime();
  switch (sub.status) {
    case 'canceled':
      if (left <= 0 || left > ENDING_DAYS * DAY_MS) return null;
      if (
        sub.canceledAt &&
        now.getTime() - sub.canceledAt.getTime() < QUIET_AFTER_CANCEL_MS
      )
        return null;
      return { kind: 'ending', until: end };
    case 'active':
      if (left <= 0) return null;
      if (!sub.hasCard)
        return left <= ENDING_DAYS * DAY_MS
          ? { kind: 'no_card', until: end }
          : null;
      return sub.trialEndsAt && left <= TRIAL_DAYS * DAY_MS
        ? { kind: 'trial_ending', until: end }
        : null;
    case 'past_due': {
      const until = accessUntil(sub)!;
      if (until <= now) return null;
      const lastDay = -left >= (PAST_DUE_GRACE_DAYS - 1) * DAY_MS;
      return { kind: lastDay ? 'last_chance' : 'payment_failed', until };
    }
    case 'expired': {
      if (!sub.endedAt) return null;
      const days = (now.getTime() - sub.endedAt.getTime()) / DAY_MS;
      if (days <= ENDED_FRESH_DAYS) return { kind: 'ended', until: end };
      if (days >= NEW_POSTS_FROM_DAYS && days <= NEW_POSTS_TO_DAYS)
        return { kind: 'new_posts', until: end };
      return null;
    }
  }
}

/** Узбекистан живёт по UTC+5 без перевода часов. */
export const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Напоминания не срочные: шлём с 9 до 21 по Ташкенту. */
export function isDaytime(now: Date): boolean {
  const hour = new Date(now.getTime() + TASHKENT_OFFSET_MS).getUTCHours();
  return hour >= 9 && hour < 21;
}
