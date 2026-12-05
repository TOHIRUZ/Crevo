// Payme Subscribe API: https://developer.help.paycom.uz (раздел Subscribe API).
// JSON-RPC на одном адресе. Методы cards.create/get_verify_code/verify идут с X-Auth: <id кассы>,
// остальные (cards.remove, receipts.*) с X-Auth: <id кассы>:<ключ кассы>.
import {
  type CardBinding,
  type CardGateway,
  type CardInput,
  type ChargeOutcome,
  type ChargeRequest,
  GatewayError,
  type VerifiedCard,
  fetchJson,
} from './gateway.js';

export const PAYME_URLS = {
  test: 'https://checkout.test.paycom.uz/api',
  prod: 'https://checkout.paycom.uz/api',
} as const;

/** Состояния чека Payme. Оплачен только 4, отменён 50, 0 создан и не оплачен, остальные в процессе. */
export const RECEIPT_PAID = 4;
export const RECEIPT_CANCELLED = 50;
export const RECEIPT_CREATED = 0;

export interface PaymeConfig {
  merchantId: string;
  key: string;
  url: string;
  /**
   * Поле счёта в настройках кассы, куда кладём наш id платежа.
   * ДОГАДКА: order_id. Должно совпадать с полем, которое заведено в кабинете Payme Business.
   */
  accountField: string;
}

interface PaymeCard {
  number: string;
  expire: string;
  token: string;
  recurrent: boolean;
  verify: boolean;
}
interface PaymeReceipt {
  _id: string;
  state: number;
}
type PaymeMessage = string | { ru?: string; uz?: string; en?: string };
interface PaymeResponse<T> {
  result?: T;
  error?: { code: number; message: PaymeMessage; data?: unknown };
}

const text = (m: PaymeMessage) =>
  typeof m === 'string' ? m : (m.ru ?? m.uz ?? m.en ?? 'Ошибка Payme');

export class PaymeGateway implements CardGateway {
  readonly provider = 'payme' as const;
  readonly live = true;
  private seq = 0;

  constructor(private readonly cfg: PaymeConfig) {}

  private async call<T>(
    method: string,
    params: object,
    auth: 'client' | 'server',
  ): Promise<T> {
    const xAuth =
      auth === 'client'
        ? this.cfg.merchantId
        : `${this.cfg.merchantId}:${this.cfg.key}`;
    const res = (await fetchJson(this.cfg.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Auth': xAuth,
        'Cache-Control': 'no-cache',
      },
      body: JSON.stringify({ id: ++this.seq, method, params }),
    })) as PaymeResponse<T>;
    if (res.error)
      throw new GatewayError(
        `payme_${res.error.code}`,
        text(res.error.message),
      );
    if (res.result === undefined)
      throw new GatewayError(
        'provider_bad_response',
        'Payme вернул пустой ответ',
        true,
      );
    return res.result;
  }

  async createCard(card: CardInput): Promise<CardBinding> {
    const { card: created } = await this.call<{ card: PaymeCard }>(
      'cards.create',
      { card: { number: card.number, expire: card.expire }, save: true },
      'client',
    );
    return this.resendCode(created.token);
  }

  async resendCode(token: string): Promise<CardBinding> {
    const res = await this.call<{ sent: boolean; phone?: string }>(
      'cards.get_verify_code',
      { token },
      'client',
    );
    return { token, phoneMask: res.phone ?? null };
  }

  async verifyCard(token: string, code: string): Promise<VerifiedCard> {
    const { card } = await this.call<{ card: PaymeCard }>(
      'cards.verify',
      { token, code },
      'client',
    );
    if (!card.recurrent)
      throw new GatewayError(
        'card_not_recurrent',
        'Эта карта не поддерживает автоматические списания. Привяжите другую карту.',
      );
    return { cardMask: card.number };
  }

  async removeCard(token: string): Promise<void> {
    await this.call('cards.remove', { token }, 'server');
  }

  async charge(req: ChargeRequest): Promise<ChargeOutcome> {
    let receipt: PaymeReceipt;
    try {
      ({ receipt } = await this.call<{ receipt: PaymeReceipt }>(
        'receipts.create',
        {
          amount: req.amountTiyin,
          account: { [this.cfg.accountField]: req.paymentId },
          description: req.description,
        },
        'server',
      ));
    } catch (err) {
      // Чек не создан или создан, но не оплачен: деньги не списаны.
      return { status: 'failed', error: errorCode(err) };
    }

    try {
      const paid = await this.call<{ receipt: PaymeReceipt }>(
        'receipts.pay',
        { id: receipt._id, token: req.token },
        'server',
      );
      return fromState(paid.receipt.state, receipt._id);
    } catch (err) {
      if (err instanceof GatewayError && !err.transient)
        return {
          status: 'failed',
          error: err.code,
          providerPaymentId: receipt._id,
        };
      // Не знаем, прошло ли списание: сверим по чеку позже.
      return { status: 'pending', providerPaymentId: receipt._id };
    }
  }

  async check(
    _req: ChargeRequest,
    receiptId: string | null,
  ): Promise<ChargeOutcome> {
    if (!receiptId) return { status: 'failed', error: 'receipt_not_created' };
    try {
      const res = await this.call<{ state: number }>(
        'receipts.check',
        { id: receiptId },
        'server',
      );
      const outcome = fromState(res.state, receiptId);
      // Чек создан, но так и не оплачен: попытка не прошла.
      if (res.state === RECEIPT_CREATED)
        return {
          status: 'failed',
          error: 'not_paid',
          providerPaymentId: receiptId,
        };
      return outcome;
    } catch {
      return { status: 'pending', providerPaymentId: receiptId };
    }
  }
}

function fromState(state: number, receiptId: string): ChargeOutcome {
  if (state === RECEIPT_PAID)
    return { status: 'succeeded', providerPaymentId: receiptId };
  if (state === RECEIPT_CANCELLED)
    return {
      status: 'failed',
      error: 'receipt_cancelled',
      providerPaymentId: receiptId,
    };
  return { status: 'pending', providerPaymentId: receiptId };
}

const errorCode = (err: unknown) =>
  err instanceof GatewayError ? err.code : 'provider_error';
