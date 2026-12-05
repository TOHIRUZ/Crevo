// Абстракция платёжной системы. Реальные шлюзы (Payme, Click, App Store, Google Play)
// будут отдельными реализациями этого интерфейса.
import { Injectable } from '@nestjs/common';
import type { PaymentProvider } from '@crevo/shared';

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export interface ChargeRequest {
  subscriberId: string;
  creatorId: string;
  tierId: string;
  amountTiyin: number;
  /** Сохранённая ссылка на карту или подписку у провайдера, при продлении. */
  providerRef?: string | null;
}

export type ChargeResult =
  { ok: true; providerRef: string } | { ok: false; error: string };

export interface PaymentGateway {
  /** null для тестового шлюза. */
  readonly provider: PaymentProvider | null;
  charge(req: ChargeRequest): Promise<ChargeResult>;
}

/** Шлюз для разработки и тестов: списание всегда проходит, если не попросить ошибку. */
@Injectable()
export class FakePaymentGateway implements PaymentGateway {
  readonly provider = null;
  readonly charges: ChargeRequest[] = [];
  failNext = false;

  charge(req: ChargeRequest): Promise<ChargeResult> {
    this.charges.push(req);
    if (this.failNext) {
      this.failNext = false;
      return Promise.resolve({ ok: false, error: 'card_declined' });
    }
    return Promise.resolve({
      ok: true,
      providerRef:
        req.providerRef ?? `fake_${req.subscriberId}_${req.creatorId}`,
    });
  }
}
