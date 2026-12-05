// Тестовый провайдер выплат: для разработки, e2e и стенда, пока нет договора на выплаты.
// Карта, оканчивающаяся на 0002, сохраняется, но выплата на неё не проходит.
import { randomUUID } from 'node:crypto';
import { maskCard } from '../domain/earnings.js';
import {
  type PayoutOutcome,
  type PayoutProvider,
  PayoutProviderError,
  type PayoutRequest,
  type RegisteredCard,
} from './provider.js';

export const FAKE_PAYOUT_DECLINED_SUFFIX = '0002';

export class FakePayoutProvider implements PayoutProvider {
  readonly name = 'fake';
  readonly live = false;
  readonly sent: PayoutRequest[] = [];
  failNext = false;
  processingNext = false;
  readonly checkResults = new Map<string, PayoutOutcome>();
  private readonly cards = new Map<string, string>();

  registerCard(number: string): Promise<RegisteredCard> {
    if (number.endsWith('0000'))
      return Promise.reject(
        new PayoutProviderError(
          'card_not_found',
          'Карта не найдена или не принимает переводы',
        ),
      );
    const token = `fake_payout_${randomUUID()}`;
    this.cards.set(token, number.slice(-4));
    return Promise.resolve({
      token,
      cardMask: maskCard(number),
      holderName: 'TEST CARDHOLDER',
    });
  }

  send(req: PayoutRequest): Promise<PayoutOutcome> {
    this.sent.push(req);
    const providerPayoutId = `fake_payout_${this.sent.length}`;
    const last4 = this.cards.get(req.cardToken);
    if (this.failNext || !last4 || last4 === FAKE_PAYOUT_DECLINED_SUFFIX) {
      this.failNext = false;
      return Promise.resolve({
        status: 'failed',
        error: last4 ? 'card_declined' : 'card_not_found',
        providerPayoutId,
      });
    }
    if (this.processingNext) {
      this.processingNext = false;
      return Promise.resolve({ status: 'processing', providerPayoutId });
    }
    return Promise.resolve({ status: 'paid', providerPayoutId });
  }

  check(
    req: PayoutRequest,
    providerPayoutId: string | null,
  ): Promise<PayoutOutcome> {
    return Promise.resolve(
      this.checkResults.get(req.payoutId) ?? {
        status: 'paid',
        providerPayoutId: providerPayoutId ?? 'fake_checked',
      },
    );
  }
}

/**
 * PAYOUT_PROVIDER=fake или (без настоящего провайдера) тестовый, если разрешены тестовые платежи:
 * PAYMENTS_ALLOW_FAKE=true или NODE_ENV не production. Иначе выплаты не подключены (null).
 */
export function payoutProviderFromEnv(
  env: Record<string, string | undefined> = process.env,
): PayoutProvider | null {
  const allowFake =
    env.PAYMENTS_ALLOW_FAKE !== undefined
      ? env.PAYMENTS_ALLOW_FAKE === 'true'
      : env.NODE_ENV !== 'production';
  const name = env.PAYOUT_PROVIDER ?? (allowFake ? 'fake' : '');
  if (name === 'fake') return allowFake ? new FakePayoutProvider() : null;
  if (name === '') return null;
  throw new Error(
    `PAYOUT_PROVIDER=${name}: такой провайдер выплат ещё не подключён`,
  );
}
