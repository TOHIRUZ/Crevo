import { z } from 'zod';

/** Платёжные системы карт, на которые выплачиваем авторам. */
export const payoutCardBrandSchema = z.enum(['uzcard', 'humo']);
export type PayoutCardBrand = z.infer<typeof payoutCardBrandSchema>;

/**
 * ДОГАДКА: определяем систему по первым цифрам номера.
 * Uzcard: 8600, 5614. Humo: 9860. Остальные карты (Visa, Mastercard) для выплат не принимаем.
 */
export function payoutCardBrand(number: string): PayoutCardBrand | null {
  const n = number.replace(/\D/g, '');
  if (n.length !== 16) return null;
  if (n.startsWith('8600') || n.startsWith('5614')) return 'uzcard';
  if (n.startsWith('9860')) return 'humo';
  return null;
}

/** Карта для выплат: только номер, без срока и SMS (деньги на карту, а не с карты). */
export const addPayoutCardSchema = z.object({
  number: z
    .string()
    .transform((v) => v.replace(/[\s-]/g, ''))
    .pipe(
      z
        .string()
        .regex(/^\d{16}$/, 'Номер карты: 16 цифр')
        .refine(
          (v) => payoutCardBrand(v) !== null,
          'Выплаты возможны только на карты Uzcard и Humo',
        ),
    ),
});
export type AddPayoutCardInput = z.input<typeof addPayoutCardSchema>;

export const requestPayoutSchema = z.object({
  /** Сумма в тийинах. */
  amountTiyin: z.number().int().positive(),
  payoutCardId: z.string().min(1),
});
export type RequestPayoutInput = z.infer<typeof requestPayoutSchema>;

export const rejectPayoutSchema = z.object({
  reason: z.string().trim().min(1, 'Укажите причину').max(500),
});
export type RejectPayoutInput = z.infer<typeof rejectPayoutSchema>;

export const payoutStatusSchema = z.enum([
  'requested', // ждёт проверки
  'processing', // отправлена в платёжную систему
  'paid',
  'failed', // платёжная система отказала, деньги вернулись на баланс
  'rejected', // отклонена, деньги вернулись на баланс
  'canceled', // отменена автором
]);
export type PayoutStatus = z.infer<typeof payoutStatusSchema>;

export interface PayoutCardView {
  id: string;
  brand: PayoutCardBrand;
  cardMask: string;
  holderName: string | null;
  createdAt: string;
}

export interface PayoutView {
  id: string;
  amountTiyin: number;
  status: PayoutStatus;
  cardMask: string;
  brand: PayoutCardBrand;
  error: string | null;
  rejectReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  paidAt: string | null;
}

/** Кабинет доходов автора. Все суммы в тийинах. */
export interface EarningsView {
  balance: {
    /** Можно вывести прямо сейчас. */
    availableTiyin: number;
    /** Доход, который станет доступен после защитного срока. */
    pendingTiyin: number;
    /** В незавершённой заявке на выплату. */
    inPayoutTiyin: number;
    /** Уже выплачено на карты. */
    paidOutTiyin: number;
  };
  lifetime: {
    grossTiyin: number;
    feeTiyin: number;
    netTiyin: number;
    payments: number;
  };
  /** По месяцам (время Ташкента), новые сверху, до 12 месяцев. month: YYYY-MM. */
  monthly: {
    month: string;
    grossTiyin: number;
    feeTiyin: number;
    netTiyin: number;
    payments: number;
  }[];
  /** Последние начисления. */
  recent: {
    id: string;
    grossTiyin: number;
    feeTiyin: number;
    netTiyin: number;
    availableAt: string;
    createdAt: string;
    subscriberName: string | null;
    tierTitle: string | null;
    /** Купленный пост (kind = post_purchase). */
    postTitle: string | null;
    /** Купленный курс (kind = course_purchase). */
    courseTitle: string | null;
    /** Сообщение к донату. */
    message: string | null;
    kind:
      | 'initial'
      | 'renewal'
      | 'donation'
      | 'post_purchase'
      | 'course_purchase'
      | 'message_purchase'
      | null;
  }[];
  rules: {
    /** Комиссия платформы в процентах, например 10. */
    feePercent: number;
    holdDays: number;
    minPayoutTiyin: number;
    /** false: тестовый провайдер, настоящие деньги не уходят. null: выплаты не подключены. */
    providerLive: boolean | null;
  };
}
