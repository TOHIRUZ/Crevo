// Скидка ушедшим подписчикам. Хранится как промокод с winback = true: от этого продления со скидкой,
// журнал использований и отчёты работают так же, как у обычных кодов.
import { WINBACK_AFTER_DAYS, WINBACK_WINDOW_DAYS } from '@crevo/shared';
import type { Prisma, PromoCode } from '../generated/prisma/client.js';
import { addDays } from './promo.js';

type Db = Prisma.TransactionClient;

/** Ушедшие, которым скидка открыта сейчас: когда закончилась подписка и не возвращались ли по скидке раньше. */
export const winbackAudience = (
  creatorId: string,
  now: Date,
): Prisma.SubscriptionWhereInput => ({
  creatorId,
  status: 'expired',
  endedAt: {
    gt: addDays(now, -(WINBACK_AFTER_DAYS + WINBACK_WINDOW_DAYS)),
    lte: addDays(now, -WINBACK_AFTER_DAYS),
  },
  subscriber: {
    deletedAt: null,
    blockedAt: null,
    // Скидка один раз на подписчика, даже если автор потом поменял её размер.
    promoRedemptions: { none: { promoCode: { creatorId, winback: true } } },
  },
});

/** Скидка на возвращение для этого подписчика; null, если не положена или автор её не включил. */
export async function findWinback(
  db: Db,
  creatorId: string,
  subscriberId: string,
  now: Date,
): Promise<{ promo: PromoCode; until: Date } | null> {
  const promo = await db.promoCode.findFirst({
    where: { creatorId, winback: true, disabledAt: null },
    orderBy: { createdAt: 'desc' },
  });
  if (!promo) return null;
  const sub = await db.subscription.findFirst({
    where: { ...winbackAudience(creatorId, now), subscriberId },
    select: { endedAt: true },
  });
  if (!sub?.endedAt) return null;
  return {
    promo,
    until: addDays(sub.endedAt, WINBACK_AFTER_DAYS + WINBACK_WINDOW_DAYS),
  };
}
