import { gatewaysFromEnv } from './gateways.js';

describe('gatewaysFromEnv', () => {
  it('без ключей вне продакшена: тестовые шлюзы', () => {
    const map = gatewaysFromEnv({});
    expect([...map.values()].map((g) => [g.provider, g.live])).toEqual([
      ['payme', false],
      ['click', false],
    ]);
  });

  it('в продакшене без ключей оплата выключена, если явно не разрешить тест', () => {
    expect(gatewaysFromEnv({ NODE_ENV: 'production' }).size).toBe(0);
    expect(
      gatewaysFromEnv({ NODE_ENV: 'production', PAYMENTS_ALLOW_FAKE: 'true' })
        .size,
    ).toBe(2);
  });

  it('с ключами: настоящие шлюзы', () => {
    const map = gatewaysFromEnv({
      NODE_ENV: 'production',
      PAYME_MERCHANT_ID: 'm',
      PAYME_KEY: 'k',
      CLICK_SERVICE_ID: '1',
      CLICK_MERCHANT_USER_ID: '2',
      CLICK_SECRET_KEY: 's',
    });
    expect(map.get('payme')?.live).toBe(true);
    expect(map.get('click')?.live).toBe(true);
  });
});
