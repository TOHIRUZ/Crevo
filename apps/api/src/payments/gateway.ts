// Общий интерфейс платёжных шлюзов с привязкой карты: Payme (Subscribe API) и Click (Merchant API).
// Схема одна: карта -> токен -> подтверждение кодом из SMS -> списания по токену с нашего сервера.
import type { CardProvider } from '@crevo/shared';

export type { CardProvider };

export const PAYMENT_GATEWAYS = Symbol('PAYMENT_GATEWAYS');

/** Шлюзы по провайдеру. Нет ключа в карте: провайдер на этом сервере не подключён. */
export type GatewayMap = Map<CardProvider, CardGateway>;

export interface CardInput {
  /** 16 цифр без пробелов. */
  number: string;
  /** MMYY. */
  expire: string;
}

export interface CardBinding {
  token: string;
  /** Маска телефона, на который ушёл код. */
  phoneMask: string | null;
}

export interface VerifiedCard {
  /** Маска номера карты для показа пользователю. */
  cardMask: string;
}

export interface ChargeRequest {
  /** Наш id платежа: уходит провайдеру как номер заказа, по нему же ищем платёж при сверке. */
  paymentId: string;
  amountTiyin: number;
  token: string;
  description: string;
  createdAt: Date;
}

export type ChargeOutcome =
  | { status: 'succeeded'; providerPaymentId: string }
  | { status: 'failed'; error: string; providerPaymentId?: string | null }
  /** Ответ не окончательный (таймаут, обработка): сверяем позже через check(). */
  | { status: 'pending'; providerPaymentId?: string | null };

export interface CardGateway {
  readonly provider: CardProvider;
  /** false у тестового шлюза: настоящие деньги не списываются. */
  readonly live: boolean;
  /** Создаёт токен карты и отправляет SMS с кодом. */
  createCard(card: CardInput): Promise<CardBinding>;
  /** Повторно отправить код. */
  resendCode(token: string): Promise<CardBinding>;
  verifyCard(token: string, code: string): Promise<VerifiedCard>;
  removeCard(token: string): Promise<void>;
  /**
   * Списание по токену. Не бросает исключений: сетевые сбои после отправки списания
   * возвращаются как pending, чтобы не списать дважды и не потерять оплату.
   */
  charge(req: ChargeRequest): Promise<ChargeOutcome>;
  /** Сверка платежа, который остался pending. */
  check(
    req: ChargeRequest,
    providerPaymentId: string | null,
  ): Promise<ChargeOutcome>;
}

/**
 * Ошибка провайдера при работе с картой (неверный номер, неверный код, карта без SMS-информирования).
 * code уходит клиенту как машинный код ошибки, message показываем человеку.
 */
export class GatewayError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** true: провайдер недоступен или ответил непонятно, а не отказал. */
    readonly transient = false,
  ) {
    super(message);
  }
}

export const formatSum = (tiyin: number) =>
  `${(tiyin / 100).toLocaleString('ru-RU').replace(/ /g, ' ')} сум`;

/** fetch с таймаутом. Ошибка сети или таймаут: GatewayError transient. */
export async function fetchJson(
  url: string,
  init: RequestInit & { timeoutMs?: number },
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(init.timeoutMs ?? 30_000),
    });
  } catch (err) {
    throw new GatewayError(
      'provider_unreachable',
      `Платёжная система не ответила: ${(err as Error).name}`,
      true,
    );
  }
  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new GatewayError(
      'provider_bad_response',
      `Платёжная система вернула не JSON (HTTP ${res.status})`,
      true,
    );
  }
}
