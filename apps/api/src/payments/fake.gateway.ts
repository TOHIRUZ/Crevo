// Тестовый шлюз: для разработки, e2e-тестов и стенда, пока нет договоров с Payme и Click.
// Код из SMS всегда 666666. Карта, оканчивающаяся на 0002, привязывается, но списание отклоняется.
import { randomUUID } from 'node:crypto';
import {
  type CardBinding,
  type CardGateway,
  type CardInput,
  type CardProvider,
  type ChargeOutcome,
  type ChargeRequest,
  GatewayError,
  type VerifiedCard,
} from './gateway.js';

export const FAKE_SMS_CODE = '666666';
export const FAKE_DECLINED_CARD_SUFFIX = '0002';

export class FakeCardGateway implements CardGateway {
  readonly live = false;
  readonly charges: ChargeRequest[] = [];
  /** Следующее списание отклонить. */
  failNext = false;
  /** Следующее списание вернуть как pending (как при таймауте). */
  pendingNext = false;
  /** Итог для check() по id платежа. По умолчанию pending превращается в успех. */
  readonly checkResults = new Map<string, ChargeOutcome>();
  private readonly cards = new Map<
    string,
    { last4: string; verified: boolean }
  >();

  constructor(readonly provider: CardProvider) {}

  createCard(card: CardInput): Promise<CardBinding> {
    if (card.number.startsWith('0000'))
      return Promise.reject(
        new GatewayError(`${this.provider}_card_rejected`, 'Карта не найдена'),
      );
    const token = `fake_${this.provider}_${randomUUID()}`;
    this.cards.set(token, { last4: card.number.slice(-4), verified: false });
    return Promise.resolve({ token, phoneMask: '+998 ** *** ** 12' });
  }

  resendCode(token: string): Promise<CardBinding> {
    return Promise.resolve({ token, phoneMask: '+998 ** *** ** 12' });
  }

  verifyCard(token: string, code: string): Promise<VerifiedCard> {
    const card = this.cards.get(token);
    if (!card)
      return Promise.reject(
        new GatewayError('card_not_found', 'Карта не найдена'),
      );
    if (code !== FAKE_SMS_CODE)
      return Promise.reject(
        new GatewayError('invalid_code', 'Неверный код из SMS'),
      );
    card.verified = true;
    return Promise.resolve({ cardMask: `8600 **** **** ${card.last4}` });
  }

  removeCard(token: string): Promise<void> {
    this.cards.delete(token);
    return Promise.resolve();
  }

  charge(req: ChargeRequest): Promise<ChargeOutcome> {
    this.charges.push(req);
    const providerPaymentId = `fake_pay_${this.charges.length}`;
    const card = this.cards.get(req.token);
    if (this.failNext || card?.last4 === FAKE_DECLINED_CARD_SUFFIX || !card) {
      this.failNext = false;
      return Promise.resolve({
        status: 'failed',
        error: card ? 'card_declined' : 'card_not_found',
        providerPaymentId,
      });
    }
    if (this.pendingNext) {
      this.pendingNext = false;
      return Promise.resolve({ status: 'pending', providerPaymentId });
    }
    return Promise.resolve({ status: 'succeeded', providerPaymentId });
  }

  check(
    req: ChargeRequest,
    providerPaymentId: string | null,
  ): Promise<ChargeOutcome> {
    return Promise.resolve(
      this.checkResults.get(req.paymentId) ?? {
        status: 'succeeded',
        providerPaymentId: providerPaymentId ?? 'fake_checked',
      },
    );
  }
}
