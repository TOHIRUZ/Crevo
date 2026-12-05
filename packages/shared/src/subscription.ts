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
});
export type Tier = z.infer<typeof tierSchema>;

export const createTierSchema = tierSchema
  .pick({ title: true, priceMonthlyTiyin: true, level: true })
  .extend({ description: z.string().max(2000).optional() });
export type CreateTierInput = z.infer<typeof createTierSchema>;

/** Цену и уровень менять нельзя: на них завязаны оплаченные подписки и доступ к постам. */
export const updateTierSchema = z
  .object({
    title: z.string().min(1).max(80),
    description: z.string().max(2000),
    isArchived: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: 'Пустое изменение' });
export type UpdateTierInput = z.infer<typeof updateTierSchema>;
