// Провайдер выплат на карты Uzcard и Humo. Конкретный (Payme, Click, банк или агрегатор)
// подключим после договора; пока работает тестовый, а сам интерфейс от провайдера не зависит.

export const PAYOUT_PROVIDER = Symbol('PAYOUT_PROVIDER');

export interface RegisteredCard {
  /** Токен карты у провайдера: по нему отправляем выплаты, номер у нас не хранится. */
  token: string;
  cardMask: string;
  /** Имя держателя, если провайдер его отдаёт (так автор видит, что карта его). */
  holderName: string | null;
}

export interface PayoutRequest {
  /** Наш id выплаты: уходит провайдеру как номер операции, повтор с тем же id не должен платить дважды. */
  payoutId: string;
  amountTiyin: number;
  cardToken: string;
  description: string;
}

export type PayoutOutcome =
  | { status: 'paid'; providerPayoutId: string }
  | { status: 'failed'; error: string; providerPayoutId?: string | null }
  /** Ответ не окончательный: сверяем позже через check(). */
  | { status: 'processing'; providerPayoutId?: string | null };

export interface PayoutProvider {
  readonly name: string;
  /** false у тестового провайдера: деньги никуда не уходят. */
  readonly live: boolean;
  /** Проверяет, что карта существует и принимает переводы, и возвращает токен. */
  registerCard(number: string): Promise<RegisteredCard>;
  /** Не бросает исключений: сбой после отправки возвращается как processing, чтобы не заплатить дважды. */
  send(req: PayoutRequest): Promise<PayoutOutcome>;
  check(
    req: PayoutRequest,
    providerPayoutId: string | null,
  ): Promise<PayoutOutcome>;
}

/** Отказ провайдера при проверке карты: code машинный, message для человека. */
export class PayoutProviderError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
