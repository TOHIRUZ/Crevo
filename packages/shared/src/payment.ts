import { z } from 'zod';

/** Через кого привязана карта на сайте. Магазины приложений карт не привязывают. */
export const cardProviderSchema = z.enum(['payme', 'click']);
export type CardProvider = z.infer<typeof cardProviderSchema>;

export const paymentStatusSchema = z.enum([
  'pending', // списание отправлено, ответ ещё не окончательный
  'succeeded',
  'failed',
]);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

/**
 * Привязка карты UzCard/Humo. Номер и срок уходят провайдеру и у нас не хранятся:
 * в базе остаётся только токен карты и маска номера.
 */
export const addCardSchema = z.object({
  provider: cardProviderSchema,
  number: z
    .string()
    .transform((v) => v.replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^\d{16}$/, 'Номер карты: 16 цифр')),
  /** Срок действия в формате MMYY, например 0329. */
  expire: z
    .string()
    .transform((v) => v.replace(/[\s/]/g, ''))
    .pipe(z.string().regex(/^(0[1-9]|1[0-2])\d{2}$/, 'Срок действия: ММГГ')),
});
export type AddCardInput = z.input<typeof addCardSchema>;

export const verifyCardSchema = z.object({
  code: z.string().regex(/^\d{4,6}$/, 'Код из SMS: 4–6 цифр'),
});
export type VerifyCardInput = z.infer<typeof verifyCardSchema>;

/** Оформление подписки или смена тарифа: чем платить. */
export const subscribeSchema = z.object({
  paymentMethodId: z.string().min(1),
  /** Промокод автора (регистр не важен). */
  promoCode: z.string().trim().max(40).optional(),
  /** Применить скидку на возвращение, которую показал GET /tiers/:id/quote. */
  winback: z.boolean().optional(),
});
export type SubscribeInput = z.infer<typeof subscribeSchema>;

export const changePaymentMethodSchema = subscribeSchema.pick({
  paymentMethodId: true,
});
