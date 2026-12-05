// Click Merchant API: https://docs.click.uz (раздел Merchant API, «card_token»).
// Все запросы с заголовком Auth: <merchant_user_id>:sha1(timestamp + secret_key):<timestamp>.
import { createHash } from 'node:crypto';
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

export const CLICK_URL = 'https://api.click.uz/v2/merchant';

/**
 * ДОГАДКА, сверить с Click при подключении: payment_status 2 = оплачен,
 * отрицательный = ошибка, 0 и 1 = в обработке.
 */
export const CLICK_PAID = 2;

export interface ClickConfig {
  serviceId: string;
  merchantUserId: string;
  secretKey: string;
  url: string;
}

interface ClickBase {
  error_code: number;
  error_note?: string;
}

export function clickAuthHeader(
  merchantUserId: string,
  secretKey: string,
  now = Date.now(),
) {
  const ts = Math.floor(now / 1000).toString();
  const digest = createHash('sha1')
    .update(ts + secretKey)
    .digest('hex');
  return `${merchantUserId}:${digest}:${ts}`;
}

export class ClickGateway implements CardGateway {
  readonly provider = 'click' as const;
  readonly live = true;

  constructor(private readonly cfg: ClickConfig) {}

  private async call<T extends ClickBase>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: object,
  ): Promise<T> {
    const res = (await fetchJson(`${this.cfg.url}/${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Auth: clickAuthHeader(this.cfg.merchantUserId, this.cfg.secretKey),
      },
      body: body ? JSON.stringify(body) : undefined,
    })) as T;
    if (typeof res?.error_code !== 'number')
      throw new GatewayError(
        'provider_bad_response',
        'Click вернул неожиданный ответ',
        true,
      );
    if (res.error_code !== 0)
      throw new GatewayError(
        `click_${res.error_code}`,
        res.error_note || 'Ошибка Click',
      );
    return res;
  }

  private get serviceId() {
    return Number(this.cfg.serviceId);
  }

  async createCard(card: CardInput): Promise<CardBinding> {
    const res = await this.call<
      ClickBase & { card_token: string; phone_number?: string }
    >('POST', 'card_token/request', {
      service_id: this.serviceId,
      card_number: card.number,
      expire_date: card.expire,
      // 0: постоянный токен для ежемесячных списаний.
      temporary: 0,
    });
    return { token: res.card_token, phoneMask: res.phone_number ?? null };
  }

  resendCode(): Promise<CardBinding> {
    // У Click нет отдельного метода: код приходит при создании токена.
    return Promise.reject(
      new GatewayError(
        'resend_not_supported',
        'Click не отправляет код повторно. Введите данные карты ещё раз.',
      ),
    );
  }

  async verifyCard(token: string, code: string): Promise<VerifiedCard> {
    const res = await this.call<ClickBase & { card_number: string }>(
      'POST',
      'card_token/verify',
      { service_id: this.serviceId, card_token: token, sms_code: Number(code) },
    );
    return { cardMask: res.card_number };
  }

  async removeCard(token: string): Promise<void> {
    await this.call(
      'DELETE',
      `card_token/${this.serviceId}/${encodeURIComponent(token)}`,
    );
  }

  async charge(req: ChargeRequest): Promise<ChargeOutcome> {
    try {
      const res = await this.call<
        ClickBase & { payment_id: number | string; payment_status: number }
      >('POST', 'card_token/payment', {
        service_id: this.serviceId,
        card_token: req.token,
        // Click принимает сумму в сумах, а не в тийинах.
        amount: req.amountTiyin / 100,
        transaction_parameter: req.paymentId,
      });
      return fromStatus(res.payment_status, String(res.payment_id));
    } catch (err) {
      if (err instanceof GatewayError && !err.transient)
        return { status: 'failed', error: err.code };
      return { status: 'pending', providerPaymentId: null };
    }
  }

  async check(
    req: ChargeRequest,
    paymentId: string | null,
  ): Promise<ChargeOutcome> {
    try {
      let id = paymentId;
      if (!id) {
        // Ответ на списание потерялся: ищем платёж по нашему id и дате.
        const day = req.createdAt.toISOString().slice(0, 10);
        const found = await this.call<ClickBase & { payment_id?: number }>(
          'GET',
          `payment/status_by_mti/${this.serviceId}/${encodeURIComponent(req.paymentId)}/${day}`,
        );
        if (!found.payment_id)
          return { status: 'failed', error: 'payment_not_found' };
        id = String(found.payment_id);
      }
      const res = await this.call<ClickBase & { payment_status: number }>(
        'GET',
        `payment/status/${this.serviceId}/${id}`,
      );
      return fromStatus(res.payment_status, id);
    } catch (err) {
      // Click отвечает ошибкой, если платежа с таким id нет: значит, списания не было.
      if (err instanceof GatewayError && !err.transient)
        return {
          status: 'failed',
          error: err.code,
          providerPaymentId: paymentId,
        };
      return { status: 'pending', providerPaymentId: paymentId };
    }
  }
}

function fromStatus(status: number, paymentId: string): ChargeOutcome {
  if (status === CLICK_PAID)
    return { status: 'succeeded', providerPaymentId: paymentId };
  if (status < 0)
    return {
      status: 'failed',
      error: `click_status_${status}`,
      providerPaymentId: paymentId,
    };
  return { status: 'pending', providerPaymentId: paymentId };
}
