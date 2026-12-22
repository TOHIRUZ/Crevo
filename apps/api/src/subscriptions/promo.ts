// Промокоды и пробный период: проверка кода, цена со скидкой, право на пробный период.
import type { PromoCode, Prisma } from '../generated/prisma/client.js';
import { badRequest } from '../common/errors.js';

type Db = Prisma.TransactionClient;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Цена со скидкой, округлённая до целых сумов (Payme и Click принимают тийины, но копейки в чеке ни к чему). */
export const discounted = (priceTiyin: number, percentOff: number) =>
  Math.max(
    100,
    Math.round((priceTiyin * (100 - percentOff)) / 100 / 100) * 100,
  );

export const addDays = (d: Date, days: number) =>
  new Date(d.getTime() + days * DAY_MS);

/**
 * Найти и проверить промокод для оформления подписки. Ошибки 400:
 * promo_invalid (нет такого или отключён), promo_expired, promo_exhausted, promo_wrong_tier, promo_used.
 */
export async function resolvePromo(
  db: Db,
  input: {
    creatorId: string;
    tierId: string;
    subscriberId: string;
    code: string | undefined;
  },
  now: Date,
): Promise<PromoCode | null> {
  const code = input.code?.trim().toUpperCase();
  if (!code) return null;
  const promo = await db.promoCode.findUnique({
    where: { creatorId_code: { creatorId: input.creatorId, code } },
  });
  if (!promo || promo.disabledAt || promo.winback)
    throw badRequest('promo_invalid');
  if (promo.expiresAt && promo.expiresAt <= now)
    throw badRequest('promo_expired');
  if (
    promo.maxRedemptions !== null &&
    promo.redeemedCount >= promo.maxRedemptions
  )
    throw badRequest('promo_exhausted');
  if (promo.tierId && promo.tierId !== input.tierId)
    throw badRequest('promo_wrong_tier');
  const used = await db.promoRedemption.findUnique({
    where: {
      promoCodeId_subscriberId: {
        promoCodeId: promo.id,
        subscriberId: input.subscriberId,
      },
    },
  });
  if (used) throw badRequest('promo_used');
  return promo;
}

/** Записать, что подписчик воспользовался кодом. Повтор (гонка двух оплат) не считаем второй раз. */
export async function redeemPromo(
  db: Db,
  promoCodeId: string,
  subscriberId: string,
) {
  const res = await db.promoRedemption.createMany({
    data: [{ promoCodeId, subscriberId }],
    skipDuplicates: true,
  });
  if (res.count > 0)
    await db.promoCode.update({
      where: { id: promoCodeId },
      data: { redeemedCount: { increment: 1 } },
    });
}

/**
 * Пробный период положен, если у тарифа он есть и подписчик раньше не был подписан на этого автора
 * (любая прежняя подписка, даже истёкшая, лишает пробного: иначе его можно брать каждый месяц).
 */
export async function trialEligible(
  db: Db,
  tier: { trialDays: number; creatorId: string },
  subscriberId: string,
) {
  if (tier.trialDays <= 0) return false;
  const before = await db.subscription.count({
    where: { subscriberId, creatorId: tier.creatorId },
  });
  return before === 0;
}

/** Сколько списать при продлении: скидка действует, пока остались платежи по промокоду. */
export function renewalPrice(sub: {
  tier: { priceMonthlyTiyin: number };
  promoCode: { id: string; percentOff: number } | null;
  promoPaymentsLeft: number;
}): { amountTiyin: number; promoCodeId?: string } {
  const full = sub.tier.priceMonthlyTiyin;
  return sub.promoCode && sub.promoPaymentsLeft > 0
    ? {
        amountTiyin: discounted(full, sub.promoCode.percentOff),
        promoCodeId: sub.promoCode.id,
      }
    : { amountTiyin: full };
}
