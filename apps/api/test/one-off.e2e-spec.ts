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
    'TRUNCATE "PostPurchase", "PromoRedemption", "PromoCode", "SubscriptionEvent", "LedgerEntry", "Payment", "PaymentMethod", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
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

describe('донаты', () => {
  it('разовое списание, доход автору с комиссией, сообщение видно автору', async () => {
    const a = await author();
    const creatorId = (await call('get', '/creators/anna')).body.id as string;
    const fan = await register('fan@example.com');
    const res = await call('post', `/creators/${creatorId}/donate`, fan, {
      paymentMethodId: await card(fan),
      amountTiyin: 5_000_000,
      message: 'Спасибо за плов!',
    });
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({
      kind: 'donation',
      status: 'succeeded',
      amountTiyin: 5_000_000,
    });
    expect(res.body.subscription).toBeNull();

    const e = (await call('get', '/creators/me/earnings', a.token)).body;
    expect(e.recent[0]).toMatchObject({
      kind: 'donation',
      grossTiyin: 5_000_000,
      message: 'Спасибо за плов!',
      subscriberName: 'fan',
    });
    // Подписки донат не даёт.
    expect(await db.subscription.count()).toBe(0);

    // Себе нельзя, меньше 1 000 сум нельзя.
    expect(
      (
        await call('post', `/creators/${creatorId}/donate`, a.token, {
          paymentMethodId: 'x',
          amountTiyin: 5_000_000,
        })
      ).body.error,
    ).toBe('cannot_donate_to_self');
    expect(
      (
        await call('post', `/creators/${creatorId}/donate`, fan, {
          paymentMethodId: 'x',
          amountTiyin: 50_000,
        })
      ).status,
    ).toBe(400);
  });

  it('отказ банка: 402, денег автору нет', async () => {
    await author();
    const creatorId = (await call('get', '/creators/anna')).body.id as string;
    const fan = await register('fan@example.com');
    const c = await call('post', '/me/payment-methods', fan, {
      provider: 'payme',
      number: '8600123456780002',
      expire: '0329',
    });
    await call('post', `/me/payment-methods/${c.body.id}/verify`, fan, {
      code: '666666',
    });
    const res = await call('post', `/creators/${creatorId}/donate`, fan, {
      paymentMethodId: c.body.id,
      amountTiyin: 1_000_000,
    });
    expect(res.status).toBe(402);
    expect(await db.ledgerEntry.count()).toBe(0);
  });
});

describe('платные посты', () => {
  it('покупка открывает закрытый пост навсегда, без подписки', async () => {
    const a = await author();
    // Открытый пост продавать нельзя.
    expect(
      (
        await call('post', '/posts', a.token, {
          title: 'Всем',
          body: 'x',
          visibility: 'public',
          priceTiyin: 1_000_000,
        })
      ).status,
    ).toBe(400);
    const post = await call('post', '/posts', a.token, {
      title: 'Рецепт',
      body: 'секрет',
      visibility: 'subscribers',
      priceTiyin: 1_500_000,
    });
    expect(post.status).toBe(201);
    const id = post.body.id as string;

    const fan = await register('fan@example.com');
    let view = (await call('get', `/posts/${id}`, fan)).body;
    expect(view).toMatchObject({ locked: true, priceTiyin: 1_500_000 });

    const bought = await call('post', `/posts/${id}/purchase`, fan, {
      paymentMethodId: await card(fan),
    });
    expect(bought.status).toBe(201);
    expect(bought.body.payment).toMatchObject({
      kind: 'post_purchase',
      status: 'succeeded',
      amountTiyin: 1_500_000,
    });
    view = (await call('get', `/posts/${id}`, fan)).body;
    expect(view).toMatchObject({
      locked: false,
      accessReason: 'purchased',
      body: 'секрет',
    });
    expect(view.stats.purchased).toBe(true);
    // Комментировать купивший тоже может.
    expect(
      (await call('post', `/posts/${id}/comments`, fan, { body: 'Вкусно' }))
        .status,
    ).toBe(201);

    // Повторно не купить; пост без цены не купить.
    expect(
      (
        await call('post', `/posts/${id}/purchase`, fan, {
          paymentMethodId: 'x',
        })
      ).body.error,
    ).toBe('already_has_access');
    const free = await call('post', '/posts', a.token, {
      title: 'Для подписчиков',
      body: 'x',
      visibility: 'subscribers',
    });
    expect(
      (
        await call('post', `/posts/${free.body.id}/purchase`, fan, {
          paymentMethodId: 'x',
        })
      ).body.error,
    ).toBe('not_for_sale');

    // Сделать купленный пост открытым с ценой тоже нельзя.
    expect(
      (await call('patch', `/posts/${id}`, a.token, { visibility: 'public' }))
        .status,
    ).toBe(400);
  });

  it('подписчику покупать не нужно', async () => {
    const a = await author();
    const post = await call('post', '/posts', a.token, {
      title: 'Рецепт',
      body: 'секрет',
      visibility: 'subscribers',
      priceTiyin: 1_500_000,
    });
    const fan = await register('fan@example.com');
    const pm = await card(fan);
    await call('post', `/tiers/${a.tierId}/subscribe`, fan, {
      paymentMethodId: pm,
    });
    expect(
      (
        await call('post', `/posts/${post.body.id}/purchase`, fan, {
          paymentMethodId: pm,
        })
      ).body.error,
    ).toBe('already_has_access');
  });
});
