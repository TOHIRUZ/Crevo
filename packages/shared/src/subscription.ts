import { z } from 'zod';

/** Где оформлена подписка. От этого зависит, кто списывает деньги. */
export const paymentProviderSchema = z.enum([
  'app_store',
  'google_play',
  'payme',
  'click',
]);
export type PaymentProvider = z.infer<typeof paymentProviderSchema>;

export const subscriptionStatusSchema = z.enum([
  'active', // оплачено, период идёт
  'past_due', // продление не прошло, действует льготный период
  'canceled', // отменена, доступ до конца оплаченного периода
  'expired', // доступа нет
]);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

export const MAX_TRIAL_DAYS = 30;

/**
 * Тариф автора: цена в месяц в тийинах (1 сум = 100 тийинов).
 * level задаёт иерархию: подписка уровня N открывает посты уровней <= N.
 */
export const tierSchema = z.object({
  id: z.string(),
  creatorId: z.string(),
  title: z.string().min(1).max(80),
  description: z.string(),
  priceMonthlyTiyin: z.number().int().positive(),
  currency: z.literal('UZS'),
  level: z.number().int().min(1).max(100),
  isArchived: z.boolean(),
  /** Пробный период для новых подписчиков, дней; 0 = без пробного. */
  trialDays: z.number().int().min(0).max(MAX_TRIAL_DAYS),
});
export type Tier = z.infer<typeof tierSchema>;

export const createTierSchema = tierSchema
  .pick({ title: true, priceMonthlyTiyin: true, level: true })
  .extend({
    description: z.string().max(2000).optional(),
    trialDays: tierSchema.shape.trialDays.optional(),
  });
export type CreateTierInput = z.infer<typeof createTierSchema>;

/** Цену и уровень менять нельзя: на них завязаны оплаченные подписки и доступ к постам. */
export const updateTierSchema = z
  .object({
    title: z.string().min(1).max(80),
    description: z.string().max(2000),
    isArchived: z.boolean(),
    trialDays: z.number().int().min(0).max(MAX_TRIAL_DAYS),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Пустое изменение' });
export type UpdateTierInput = z.infer<typeof updateTierSchema>;

// ---------- Промокоды и пробный период ----------

/** Код: латиница, цифры, дефис и подчёркивание; хранится в верхнем регистре. */
export const promoCodeTextSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,20}$/, 'От 3 до 20 символов: латиница, цифры, - и _');

export const createPromoCodeSchema = z.object({
  code: promoCodeTextSchema,
  /** Скидка 5–90%: бесплатных месяцев через промокод нет, для этого есть пробный период. */
  percentOff: z.number().int().min(5).max(90),
  /** На сколько платежей подряд действует скидка. */
  months: z.number().int().min(1).max(12).default(1),
  tierId: z.string().nullish(),
  maxRedemptions: z.number().int().min(1).max(100_000).nullish(),
  expiresAt: z.coerce.date().nullish(),
});
export type CreatePromoCodeInput = z.infer<typeof createPromoCodeSchema>;

export const updatePromoCodeSchema = z.object({ disabled: z.boolean() });
export type UpdatePromoCodeInput = z.infer<typeof updatePromoCodeSchema>;

export interface PromoCodeView {
  id: string;
  code: string;
  percentOff: number;
  months: number;
  tier: { id: string; title: string } | null;
  maxRedemptions: number | null;
  redeemedCount: number;
  expiresAt: string | null;
  disabled: boolean;
  createdAt: string;
}

/** GET /tiers/:id/quote?promo=CODE: сколько и когда спишем при оформлении (только сайт). */
export interface CheckoutQuote {
  tierId: string;
  priceTiyin: number;
  /** Пробный период, если подписчику он положен (впервые у этого автора). */
  trialDays: number;
  promo: { code: string; percentOff: number; months: number } | null;
  /** Первое списание: сумма и когда (сразу или после пробного периода). */
  firstChargeTiyin: number;
  firstChargeAt: string;
}
