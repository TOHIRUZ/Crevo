import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { FakeCardGateway } from '../src/payments/fake.gateway.js';
import { PAYMENT_GATEWAYS, type GatewayMap } from '../src/payments/gateway.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';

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
    'TRUNCATE "LedgerEntry", "Payout", "PayoutCard", "Payment", "PaymentMethod", "Media", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
});

async function call(
  method: 'get' | 'post' | 'delete',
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
    displayName: email,
  });
  expect(res.status).toBe(201);
  return res.body.token;
}

async function creatorWithTier(email: string, handle: string) {
  const token = await register(email);
  expect(
    (await call('post', '/creators', token, { handle, displayName: handle }))
      .status,
  ).toBe(201);
  const tier = await call('post', '/creators/me/tiers', token, {
    title: 'Basic',
    priceMonthlyTiyin: 2_000_000,
    level: 1,
  });
  await call('post', '/posts', token, {
    title: 'Закрытый пост',
    visibility: 'subscribers',
  });
  return { token, tierId: tier.body.id as string };
}

async function subscribe(token: string, tierId: string) {
  const card = await call('post', '/me/payment-methods', token, {
    provider: 'payme',
    number: '8600 1234 5678 0001',
    expire: '03/29',
  });
  await call('post', `/me/payment-methods/${card.body.id}/verify`, token, {
    code: '666666',
  });
  const res = await call('post', `/tiers/${tierId}/subscribe`, token, {
    paymentMethodId: card.body.id,
  });
  expect(res.body.subscription.status).toBe('active');
}

describe('DELETE /me', () => {
  it('зритель: подписка заканчивается, карта отвязана, вход и старый токен не работают, платёж остаётся', async () => {
    const author = await creatorWithTier('author@example.com', 'anna');
    const fan = await register('fan@example.com');
    await subscribe(fan, author.tierId);

    expect(
      (await call('delete', '/me', fan, { password: 'wrong-password' })).status,
    ).toBe(403);

    const res = await call('delete', '/me', fan, { password: 'password123' });
    expect(res).toEqual({ status: 200, body: { ok: true } });

    expect((await call('get', '/me', fan)).status).toBe(401);
    const login = await call('post', '/auth/login', undefined, {
      email: 'fan@example.com',
      password: 'password123',
    });
    expect(login.status).toBe(401);

    const user = await db.user.findFirstOrThrow({
      where: { deletedAt: { not: null } },
      include: { subscriptions: true, paymentMethods: true, payments: true },
    });
    expect(user.email).not.toContain('fan@example.com');
    expect(user.displayName).toBe('Удалённый аккаунт');
    expect(user.subscriptions[0].status).toBe('expired');
    expect(user.subscriptions[0].paymentMethodId).toBeNull();
    expect(user.paymentMethods.every((m) => m.removedAt)).toBe(true);
    expect(user.payments).toHaveLength(1);

    // Email снова свободен.
    await register('fan@example.com');
  });

  it('автор без денег на балансе: страница, посты и тарифы пропадают, адрес освобождается', async () => {
    const author = await creatorWithTier('author@example.com', 'anna');
    const res = await call('delete', '/me', author.token, {
      password: 'password123',
    });
    expect(res.status).toBe(200);

    expect((await call('get', '/creators/anna')).status).toBe(404);
    expect((await call('get', '/creators/anna/posts')).status).toBe(404);
    expect(await db.post.count()).toBe(0);
    const tier = await db.tier.findUniqueOrThrow({
      where: { id: author.tierId },
    });
    expect(tier.isArchived).toBe(true);

    const again = await register('new@example.com');
    expect(
      (
        await call('post', '/creators', again, {
          handle: 'anna',
          displayName: 'Anna 2',
        })
      ).status,
    ).toBe(201);
  });

  it('автор с невыведенными деньгами удалить аккаунт не может', async () => {
    const author = await creatorWithTier('author@example.com', 'anna');
    const fan = await register('fan@example.com');
    await subscribe(fan, author.tierId);

    const res = await call('delete', '/me', author.token, {
      password: 'password123',
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('balance_not_paid_out');
    expect((await call('get', '/creators/anna')).status).toBe(200);
  });
});
