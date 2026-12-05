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
  'active',
  'past_due',
  'canceled',
  'expired',
]);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

/** Тариф автора: цена в месяц в тийинах (1 сум = 100 тийинов). */
export const tierSchema = z.object({
  id: z.string(),
  creatorId: z.string(),
  title: z.string().min(1).max(80),
  priceMonthlyTiyin: z.number().int().positive(),
  currency: z.literal('UZS'),
});
export type Tier = z.infer<typeof tierSchema>;
