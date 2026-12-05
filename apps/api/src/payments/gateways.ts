// Выбор шлюзов по переменным окружения. Ключи провайдеров только в окружении, никогда в репозитории.
import { ClickGateway, CLICK_URL } from './click.gateway.js';
import { FakeCardGateway } from './fake.gateway.js';
import type { GatewayMap } from './gateway.js';
import { PAYME_URLS, PaymeGateway } from './payme.gateway.js';

type Env = Record<string, string | undefined>;

/**
 * Payme: PAYME_MERCHANT_ID + PAYME_KEY (+ PAYME_TEST=true для песочницы checkout.test.paycom.uz).
 * Click: CLICK_SERVICE_ID + CLICK_MERCHANT_USER_ID + CLICK_SECRET_KEY.
 * Без ключей провайдер работает через тестовый шлюз, если PAYMENTS_ALLOW_FAKE=true
 * (по умолчанию включено везде, кроме NODE_ENV=production).
 */
export function gatewaysFromEnv(env: Env = process.env): GatewayMap {
  const allowFake =
    env.PAYMENTS_ALLOW_FAKE !== undefined
      ? env.PAYMENTS_ALLOW_FAKE === 'true'
      : env.NODE_ENV !== 'production';
  const map: GatewayMap = new Map();

  if (env.PAYME_MERCHANT_ID && env.PAYME_KEY) {
    map.set(
      'payme',
      new PaymeGateway({
        merchantId: env.PAYME_MERCHANT_ID,
        key: env.PAYME_KEY,
        url:
          env.PAYME_API_URL ??
          (env.PAYME_TEST === 'true' ? PAYME_URLS.test : PAYME_URLS.prod),
        accountField: env.PAYME_ACCOUNT_FIELD ?? 'order_id',
      }),
    );
  } else if (allowFake) {
    map.set('payme', new FakeCardGateway('payme'));
  }

  if (
    env.CLICK_SERVICE_ID &&
    env.CLICK_MERCHANT_USER_ID &&
    env.CLICK_SECRET_KEY
  ) {
    map.set(
      'click',
      new ClickGateway({
        serviceId: env.CLICK_SERVICE_ID,
        merchantUserId: env.CLICK_MERCHANT_USER_ID,
        secretKey: env.CLICK_SECRET_KEY,
        url: env.CLICK_API_URL ?? CLICK_URL,
      }),
    );
  } else if (allowFake) {
    map.set('click', new FakeCardGateway('click'));
  }

  return map;
}
