import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { EARNINGS_CONFIG } from '../src/domain/earnings.js';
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
    .overrideProvider(EARNINGS_CONFIG)
    .useValue({ feeBps: 1000, holdDays: 7, minPayoutTiyin: 1_000_000 })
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
    'TRUNCATE "SubscriptionEvent", "WatchProgress", "LedgerEntry", "Payment", "PaymentMethod", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
});

type Method = 'get' | 'post' | 'put';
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

async function subscribe(fan: string, tierId: string) {
  const card = await call('post', '/me/payment-methods', fan, {
    provider: 'payme',
    number: '8600123456780001',
    expire: '0329',
  });
  await call('post', `/me/payment-methods/${card.body.id}/verify`, fan, {
    code: '666666',
  });
  const sub = await call('post', `/tiers/${tierId}/subscribe`, fan, {
    paymentMethodId: card.body.id,
  });
  expect(sub.status).toBe(201);
  return sub.body.subscription.id as string;
}

describe('аналитика автора', () => {
  it('просмотры, досмотры, новые и ушедшие подписчики, доход за сегодня', async () => {
    const author = await register('author@example.com');
    await call('post', '/creators', author, {
      handle: 'anna',
      displayName: 'Anna',
    });
    const tier = (
      await call('post', '/creators/me/tiers', author, {
        title: 'Basic',
        priceMonthlyTiyin: 3_000_000,
        level: 1,
      })
    ).body;
    const post = (
      await call('post', '/posts', author, {
        title: 'Видео',
        body: 'текст',
        visibility: 'subscribers',
      })
    ).body;

    const fan1 = await register('fan1@example.com');
    const fan2 = await register('fan2@example.com');
    await subscribe(fan1, tier.id);
    const sub2 = await subscribe(fan2, tier.id);

    // fan1 досмотрел, fan2 только начал, сам автор не считается.
    await call('put', `/posts/${post.id}/progress`, fan1, {
      positionSec: 600,
      durationSec: 600,
    });
    await call('put', `/posts/${post.id}/progress`, fan2, {
      positionSec: 10,
      durationSec: 600,
    });
    await call('put', `/posts/${post.id}/progress`, author, {
      positionSec: 600,
      durationSec: 600,
    });

    // fan2 отменил, период закончился: подписчик ушёл.
    await call('post', `/subscriptions/${sub2}/cancel`, fan2);
    await db.subscription.update({
      where: { id: sub2 },
      data: { currentPeriodEnd: new Date(Date.now() - 1000) },
    });
    await app.get(SubscriptionsService).renewDue(new Date());

    const res = await call('get', '/creators/me/analytics?days=7', author);
    expect(res.status).toBe(200);
    const a = res.body;
    expect(a.days).toBe(7);
    expect(a.daily).toHaveLength(7);
    expect(a.daily[6].date).toBe(a.to);
    expect(a.totals).toEqual({
      views: 2,
      completions: 1,
      newSubscribers: 2,
      lostSubscribers: 1,
      incomeTiyin: 5_400_000,
    });
    expect(a.daily[6]).toMatchObject(a.totals);
    expect(a.previous.views).toBe(0);
    expect(a.activeSubscribers).toBe(1);
    expect(a.topPosts).toEqual([
      expect.objectContaining({ postId: post.id, views: 2, completions: 1 }),
    ]);

    // Пересмотр с начала не добавляет второй досмотр.
    await call('put', `/posts/${post.id}/progress`, fan1, { positionSec: 5 });
    await call('put', `/posts/${post.id}/progress`, fan1, {
      positionSec: 600,
    });
    const again = await call('get', '/creators/me/analytics?days=7', author);
    expect(again.body.totals.completions).toBe(1);
  });

  it('только для авторов и только 7, 30 или 90 дней', async () => {
    const fan = await register('fan@example.com');
    expect((await call('get', '/creators/me/analytics', fan)).status).toBe(403);
    const author = await register('author@example.com');
    await call('post', '/creators', author, {
      handle: 'anna',
      displayName: 'Anna',
    });
    expect(
      (await call('get', '/creators/me/analytics?days=5', author)).status,
    ).toBe(400);
    const def = await call('get', '/creators/me/analytics', author);
    expect(def.body.days).toBe(30);
    expect(def.body.daily).toHaveLength(30);
  });
});
