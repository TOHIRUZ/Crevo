import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { FakeCardGateway } from '../src/payments/fake.gateway.js';
import { PAYMENT_GATEWAYS, type GatewayMap } from '../src/payments/gateway.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';
import { SubscriptionsService } from '../src/subscriptions/subscriptions.service.js';

const gateways: GatewayMap = new Map([
  ['payme', new FakeCardGateway('payme')],
  ['click', new FakeCardGateway('click')],
]);

let app: INestApplication<App>;
let db: PrismaService;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PAYMENT_GATEWAYS)
    .useValue(gateways)
    .compile();
  app = moduleRef.createNestApplication();
  await app.init();
  db = app.get(PrismaService);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await truncate(
    db,
    'TRUNCATE "PromoRedemption", "PromoCode", "SubscriptionEvent", "LedgerEntry", "Payment", "PaymentMethod", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
});

type Method = 'get' | 'post' | 'patch';
async function call(
  method: Method,
  url: string,
  token?: string,
  body?: object,
) {
  let req = request(app.getHttpServer())[method](url);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  const res = body ? await req.send(body) : await req;
  return { status: res.status, body: res.body };
}

async function register(email: string): Promise<string> {
  const res = await call('post', '/auth/register', undefined, {
    email,
    password: 'password123',
    displayName: email.split('@')[0],
  });
  expect(res.status).toBe(201);
  return res.body.token;
}

async function card(fan: string) {
  const c = await call('post', '/me/payment-methods', fan, {
    provider: 'payme',
    number: '8600123456780001',
    expire: '0329',
  });
  await call('post', `/me/payment-methods/${c.body.id}/verify`, fan, {
    code: '666666',
  });
  return c.body.id as string;
}

/** Автор с тарифом 30 000 сум. */
async function author(trialDays = 0) {
  const token = await register('author@example.com');
  await call('post', '/creators', token, {
    handle: 'anna',
    displayName: 'Anna',
  });
  const tier = await call('post', '/creators/me/tiers', token, {
    title: 'Basic',
    priceMonthlyTiyin: 3_000_000,
    level: 1,
    trialDays,
  });
  expect(tier.status).toBe(201);
  expect(tier.body.trialDays).toBe(trialDays);
  return { token, tierId: tier.body.id as string };
}

const renew = (at: Date) => app.get(SubscriptionsService).renewDue(at);

describe('промокоды', () => {
  it('скидка на первые платежи, один раз на подписчика, доход автора с суммы со скидкой', async () => {
    const a = await author();
    const created = await call('post', '/creators/me/promo-codes', a.token, {
      code: 'vesna20',
      percentOff: 20,
      months: 2,
    });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ code: 'VESNA20', redeemedCount: 0 });
    // Код уникален у автора.
    expect(
      (
        await call('post', '/creators/me/promo-codes', a.token, {
          code: 'VESNA20',
          percentOff: 10,
        })
      ).status,
    ).toBe(409);

    const fan = await register('fan@example.com');
    const quote = await call(
      'get',
      `/tiers/${a.tierId}/quote?promo=Vesna20`,
      fan,
    );
    expect(quote.body).toMatchObject({
      priceTiyin: 3_000_000,
      trialDays: 0,
      promo: { code: 'VESNA20', percentOff: 20, months: 2 },
      firstChargeTiyin: 2_400_000,
    });
    expect(
      (await call('get', `/tiers/${a.tierId}/quote?promo=NOPE`, fan)).body.error,
    ).toBe('promo_invalid');

    const sub = await call('post', `/tiers/${a.tierId}/subscribe`, fan, {
      paymentMethodId: await card(fan),
      promoCode: 'vesna20',
    });
    expect(sub.status).toBe(201);
    expect(sub.body.payment.amountTiyin).toBe(2_400_000);
    const subId = sub.body.subscription.id as string;
    expect(sub.body.subscription.promoPaymentsLeft).toBe(1);

    // Второе списание тоже со скидкой, третье по полной цене.
    let s = await db.subscription.findUniqueOrThrow({ where: { id: subId } });
    await renew(new Date(s.currentPeriodEnd.getTime() + 1000));
    s = await db.subscription.findUniqueOrThrow({ where: { id: subId } });
    expect(s.promoPaymentsLeft).toBe(0);
    await renew(new Date(s.currentPeriodEnd.getTime() + 1000));
    const amounts = (
      await db.payment.findMany({
        where: { subscriptionId: subId },
        orderBy: { createdAt: 'asc' },
      })
    ).map((p) => p.amountTiyin);
    expect(amounts).toEqual([2_400_000, 2_400_000, 3_000_000]);

    const list = await call('get', '/creators/me/promo-codes', a.token);
    expect(list.body[0].redeemedCount).toBe(1);

    // Второй раз тот же подписчик код не применит.
    expect(
      (await call('get', `/tiers/${a.tierId}/quote?promo=VESNA20`, fan)).body
        .error,
    ).toBe('promo_used');
  });

  it('лимит, срок, тариф и отключение', async () => {
    const a = await author();
    const other = await call('post', '/creators/me/tiers', a.token, {
      title: 'Pro',
      priceMonthlyTiyin: 9_000_000,
      level: 2,
    });
    const one = await call('post', '/creators/me/promo-codes', a.token, {
      code: 'ONE',
      percentOff: 50,
      maxRedemptions: 1,
      tierId: a.tierId,
    });
    expect(one.status).toBe(201);
    const fan1 = await register('fan1@example.com');
    const fan2 = await register('fan2@example.com');
    expect(
      (await call('get', `/tiers/${other.body.id}/quote?promo=ONE`, fan1)).body
        .error,
    ).toBe('promo_wrong_tier');
    const sub = await call('post', `/tiers/${a.tierId}/subscribe`, fan1, {
      paymentMethodId: await card(fan1),
      promoCode: 'ONE',
    });
    expect(sub.body.payment.amountTiyin).toBe(1_500_000);
    expect(
      (await call('get', `/tiers/${a.tierId}/quote?promo=ONE`, fan2)).body.error,
    ).toBe('promo_exhausted');

    const off = await call('post', '/creators/me/promo-codes', a.token, {
      code: 'OFF',
      percentOff: 10,
    });
    await call('patch', `/creators/me/promo-codes/${off.body.id}`, a.token, {
      disabled: true,
    });
    expect(
      (await call('get', `/tiers/${a.tierId}/quote?promo=OFF`, fan2)).body.error,
    ).toBe('promo_invalid');

    // Подписчик без страницы автора промокодов не видит.
    expect((await call('get', '/creators/me/promo-codes', fan2)).status).toBe(
      403,
    );
  });
});

describe('пробный период', () => {
  it('без списания до конца пробного, потом полная цена; второй раз не положен', async () => {
    const a = await author(7);
    const fan = await register('fan@example.com');
    const quote = await call('get', `/tiers/${a.tierId}/quote`, fan);
    expect(quote.body.trialDays).toBe(7);

    const sub = await call('post', `/tiers/${a.tierId}/subscribe`, fan, {
      paymentMethodId: await card(fan),
    });
    expect(sub.status).toBe(201);
    expect(sub.body.payment).toBeNull();
    expect(sub.body.subscription.status).toBe('active');
    expect(sub.body.subscription.trialEndsAt).toEqual(expect.any(String));
    expect(await db.payment.count()).toBe(0);
    expect(await db.ledgerEntry.count()).toBe(0);

    // Доступ есть сразу.
    const post = await call('post', '/posts', a.token, {
      title: 'Закрытый',
      body: 'секрет',
      visibility: 'subscribers',
    });
    expect((await call('get', `/posts/${post.body.id}`, fan)).body.locked).toBe(
      false,
    );

    // Конец пробного: первое списание полной цены.
    const s = await db.subscription.findUniqueOrThrow({
      where: { id: sub.body.subscription.id },
    });
    await renew(new Date(s.currentPeriodEnd.getTime() + 1000));
    const after = await db.subscription.findUniqueOrThrow({
      where: { id: s.id },
    });
    expect(after.status).toBe('active');
    expect(after.trialEndsAt).toBeNull();
    expect((await db.payment.findFirstOrThrow()).amountTiyin).toBe(3_000_000);

    // Отменил и подписался снова: пробного уже нет.
    await db.subscription.update({
      where: { id: s.id },
      data: { status: 'expired' },
    });
    expect(
      (await call('get', `/tiers/${a.tierId}/quote`, fan)).body.trialDays,
    ).toBe(0);
  });

  it('отмена во время пробного: доступ до конца, списания нет', async () => {
    const a = await author(3);
    const fan = await register('fan@example.com');
    const sub = await call('post', `/tiers/${a.tierId}/subscribe`, fan, {
      paymentMethodId: await card(fan),
    });
    const id = sub.body.subscription.id as string;
    expect(
      (await call('post', `/subscriptions/${id}/cancel`, fan)).body.status,
    ).toBe('canceled');
    const s = await db.subscription.findUniqueOrThrow({ where: { id } });
    await renew(new Date(s.currentPeriodEnd.getTime() + 1000));
    expect(
      (await db.subscription.findUniqueOrThrow({ where: { id } })).status,
    ).toBe('expired');
    expect(await db.payment.count()).toBe(0);
  });
});
