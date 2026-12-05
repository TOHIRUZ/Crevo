import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { postViewSchema } from '@crevo/shared';
import { AppModule } from '../src/app.module.js';
import {
  FakePaymentGateway,
  PAYMENT_GATEWAY,
} from '../src/payments/payment-gateway.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { SubscriptionsService } from '../src/subscriptions/subscriptions.service.js';

const DAY = 24 * 60 * 60 * 1000;
const payments = new FakePaymentGateway();
let app: INestApplication<App>;
let db: PrismaService;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PAYMENT_GATEWAY)
    .useValue(payments)
    .compile();
  app = moduleRef.createNestApplication();
  await app.init();
  db = app.get(PrismaService);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await db.$executeRawUnsafe(
    'TRUNCATE "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
  payments.charges.length = 0;
  payments.failNext = false;
});

type Method = 'get' | 'post' | 'patch' | 'delete';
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
    displayName: email,
  });
  expect(res.status).toBe(201);
  return res.body.token;
}

/** Автор с двумя тарифами и тремя постами: публичный, для подписчиков, для тарифа VIP. */
async function setupCreator() {
  const token = await register('author@example.com');
  expect(
    (
      await call('post', '/creators', token, {
        handle: 'Anna_Blog',
        displayName: 'Anna',
      })
    ).status,
  ).toBe(201);
  const basic = (
    await call('post', '/creators/me/tiers', token, {
      title: 'Basic',
      priceMonthlyTiyin: 3_000_000,
      level: 1,
    })
  ).body;
  const vip = (
    await call('post', '/creators/me/tiers', token, {
      title: 'VIP',
      priceMonthlyTiyin: 10_000_000,
      level: 2,
    })
  ).body;
  const pub = (
    await call('post', '/posts', token, {
      title: 'Hello',
      body: 'public body',
      visibility: 'public',
    })
  ).body;
  const subs = (
    await call('post', '/posts', token, {
      title: 'For fans',
      teaser: 'tease',
      body: 'fans body',
    })
  ).body;
  const vipPost = (
    await call('post', '/posts', token, {
      title: 'VIP',
      body: 'vip body',
      visibility: 'tier',
      minTierId: vip.id,
    })
  ).body;
  return { token, basic, vip, pub, subs, vipPost };
}

describe('auth', () => {
  it('регистрация, вход и /me', async () => {
    const token = await register('Fan@Example.com');
    const me = await call('get', '/me', token);
    expect(me.body.user).toMatchObject({
      email: 'fan@example.com',
      role: 'subscriber',
    });
    expect(me.body.user.passwordHash).toBeUndefined();

    expect(
      (
        await call('post', '/auth/login', undefined, {
          email: 'fan@example.com',
          password: 'wrong-pass',
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await call('post', '/auth/login', undefined, {
          email: 'fan@example.com',
          password: 'password123',
        })
      ).status,
    ).toBe(200);
    const dup = await call('post', '/auth/register', undefined, {
      email: 'fan@example.com',
      password: 'password123',
      displayName: 'x',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error).toBe('email_taken');
  });

  it('без токена или с битым токеном 401, неверные данные 400', async () => {
    expect((await call('get', '/me')).status).toBe(401);
    expect((await call('get', '/me', 'garbage')).status).toBe(401);
    const bad = await call('post', '/auth/register', undefined, {
      email: 'nope',
      password: '1',
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBe('validation_error');
  });
});

describe('автор и тарифы', () => {
  it('стать автором меняет роль, handle уникален', async () => {
    const { token } = await setupCreator();
    expect((await call('get', '/me', token)).body.user.role).toBe('creator');
    const other = await register('other@example.com');
    expect(
      (
        await call('post', '/creators', other, {
          handle: 'anna_blog',
          displayName: 'Fake',
        })
      ).status,
    ).toBe(409);
  });

  it('подписчик не может создавать тарифы и посты', async () => {
    const fan = await register('fan@example.com');
    expect(
      (
        await call('post', '/creators/me/tiers', fan, {
          title: 'x',
          priceMonthlyTiyin: 100,
          level: 1,
        })
      ).status,
    ).toBe(403);
    expect(
      (await call('post', '/posts', fan, { title: 'x', body: 'y' })).status,
    ).toBe(403);
  });

  it('публичная страница показывает активные тарифы и скрывает архивные', async () => {
    const { token, basic } = await setupCreator();
    expect(
      (await call('patch', `/tiers/${basic.id}`, token, { isArchived: true }))
        .status,
    ).toBe(200);
    const page = await call('get', '/creators/anna_blog');
    expect(page.body.tiers.map((t: { title: string }) => t.title)).toEqual([
      'VIP',
    ]);
    expect(page.body.userId).toBeUndefined();
  });

  it('пост уровня tier требует собственный тариф', async () => {
    const { token, subs } = await setupCreator();
    expect(
      (
        await call('post', '/posts', token, {
          title: 'x',
          body: 'y',
          visibility: 'tier',
        })
      ).status,
    ).toBe(400);
    expect(
      (await call('patch', `/posts/${subs.id}`, token, { visibility: 'tier' }))
        .status,
    ).toBe(400);
    const other = await register('other@example.com');
    await call('post', '/creators', other, {
      handle: 'other',
      displayName: 'Other',
    });
    const foreign = (
      await call('post', '/creators/me/tiers', other, {
        title: 'T',
        priceMonthlyTiyin: 100,
        level: 1,
      })
    ).body;
    expect(
      (
        await call('post', '/posts', token, {
          title: 'x',
          body: 'y',
          visibility: 'tier',
          minTierId: foreign.id,
        })
      ).status,
    ).toBe(400);
  });
});

describe('доступ к постам', () => {
  it('гость видит только публичный пост, закрытые без body и по контракту', async () => {
    const { pub, subs, vipPost } = await setupCreator();
    expect((await call('get', `/posts/${pub.id}`)).body).toMatchObject({
      locked: false,
      body: 'public body',
    });
    const locked = (await call('get', `/posts/${subs.id}`)).body;
    expect(postViewSchema.parse(locked)).toMatchObject({
      locked: true,
      body: null,
      teaser: 'tease',
      accessReason: 'login_required',
    });
    expect((await call('get', `/posts/${vipPost.id}`)).body.locked).toBe(true);
  });

  it('Basic открывает посты для подписчиков, но не VIP; повышение тарифа открывает всё', async () => {
    const { basic, vip, subs, vipPost } = await setupCreator();
    const fan = await register('fan@example.com');
    expect(
      (await call('get', `/posts/${subs.id}`, fan)).body.accessReason,
    ).toBe('subscription_required');

    expect(
      (await call('post', `/tiers/${basic.id}/subscribe`, fan)).status,
    ).toBe(201);
    expect((await call('get', `/posts/${subs.id}`, fan)).body).toMatchObject({
      locked: false,
      body: 'fans body',
    });
    expect((await call('get', `/posts/${vipPost.id}`, fan)).body).toMatchObject(
      { locked: true, accessReason: 'higher_tier_required' },
    );

    const upgraded = await call('post', `/tiers/${vip.id}/subscribe`, fan);
    expect(upgraded.body.tier.title).toBe('VIP');
    expect((await call('get', `/posts/${vipPost.id}`, fan)).body.locked).toBe(
      false,
    );
    expect(await db.subscription.count()).toBe(1);

    const feed = await call('get', '/creators/anna_blog/posts', fan);
    expect(feed.body.items.every((p: { locked: boolean }) => !p.locked)).toBe(
      true,
    );
  });

  it('автор видит свои закрытые посты без подписки', async () => {
    const { token, vipPost } = await setupCreator();
    expect(
      (await call('get', `/posts/${vipPost.id}`, token)).body,
    ).toMatchObject({ locked: false, accessReason: 'owner' });
  });

  it('отложенный пост не виден до публикации, но виден автору', async () => {
    const { token } = await setupCreator();
    const later = new Date(Date.now() + DAY).toISOString();
    const post = (
      await call('post', '/posts', token, {
        title: 'Soon',
        body: 'b',
        visibility: 'public',
        publishedAt: later,
      })
    ).body;
    expect((await call('get', `/posts/${post.id}`)).status).toBe(404);
    expect((await call('get', `/posts/${post.id}`, token)).status).toBe(200);
    expect(
      (await call('get', '/creators/anna_blog/posts')).body.items,
    ).toHaveLength(3);
    expect(
      (await call('get', '/creators/anna_blog/posts', token)).body.items,
    ).toHaveLength(4);
  });

  it('лента автора с пагинацией', async () => {
    await setupCreator();
    const page1 = await call('get', '/creators/anna_blog/posts?limit=2');
    expect(page1.body.items).toHaveLength(2);
    const page2 = await call(
      'get',
      `/creators/anna_blog/posts?limit=2&cursor=${page1.body.nextCursor}`,
    );
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.nextCursor).toBeNull();
    const all = [...page1.body.items, ...page2.body.items];
    expect(all.filter((p: { locked: boolean }) => p.locked)).toHaveLength(2);
  });
});

describe('подписки', () => {
  it('нельзя подписаться на себя и дважды на тот же тариф', async () => {
    const { token, basic } = await setupCreator();
    expect(
      (await call('post', `/tiers/${basic.id}/subscribe`, token)).status,
    ).toBe(400);
    const fan = await register('fan@example.com');
    await call('post', `/tiers/${basic.id}/subscribe`, fan);
    expect(
      (await call('post', `/tiers/${basic.id}/subscribe`, fan)).status,
    ).toBe(409);
  });

  it('неудачная оплата не создаёт подписку', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    payments.failNext = true;
    const res = await call('post', `/tiers/${basic.id}/subscribe`, fan);
    expect(res.status).toBe(402);
    expect(res.body.error).toBe('payment_failed');
    expect(await db.subscription.count()).toBe(0);
  });

  it('отмена сохраняет доступ до конца периода, возобновление работает, чужую подписку не тронуть', async () => {
    const { basic, subs } = await setupCreator();
    const fan = await register('fan@example.com');
    const sub = (await call('post', `/tiers/${basic.id}/subscribe`, fan)).body;

    const stranger = await register('stranger@example.com');
    expect(
      (await call('post', `/subscriptions/${sub.id}/cancel`, stranger)).status,
    ).toBe(404);

    const canceled = await call('post', `/subscriptions/${sub.id}/cancel`, fan);
    expect(canceled.body).toMatchObject({
      status: 'canceled',
      cancelAtPeriodEnd: true,
    });
    expect((await call('get', `/posts/${subs.id}`, fan)).body.locked).toBe(
      false,
    );

    expect(
      (await call('post', `/subscriptions/${sub.id}/resume`, fan)).body.status,
    ).toBe('active');
    const mine = await call('get', '/me/subscriptions', fan);
    expect(mine.body[0].creator.handle).toBe('anna_blog');
  });

  it('renewDue: продление, неуплата с льготным периодом, истечение', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    const sub = (await call('post', `/tiers/${basic.id}/subscribe`, fan)).body;
    const service = app.get(SubscriptionsService);
    const end = new Date(sub.currentPeriodEnd);

    expect(await service.renewDue(new Date(end.getTime() + 1000))).toEqual({
      renewed: 1,
      pastDue: 0,
      expired: 0,
    });
    const renewed = await db.subscription.findUniqueOrThrow({
      where: { id: sub.id },
    });
    expect(renewed.currentPeriodStart.toISOString()).toBe(end.toISOString());
    expect(renewed.currentPeriodEnd > end).toBe(true);

    const end2 = renewed.currentPeriodEnd;
    payments.failNext = true;
    expect(
      (await service.renewDue(new Date(end2.getTime() + DAY))).pastDue,
    ).toBe(1);
    expect(
      (await db.subscription.findUniqueOrThrow({ where: { id: sub.id } }))
        .status,
    ).toBe('past_due');

    payments.failNext = true;
    expect(
      (await service.renewDue(new Date(end2.getTime() + 4 * DAY))).expired,
    ).toBe(1);
    expect(
      (await db.subscription.findUniqueOrThrow({ where: { id: sub.id } }))
        .status,
    ).toBe('expired');

    expect(
      (await call('post', `/tiers/${basic.id}/subscribe`, fan)).body.status,
    ).toBe('active');
  });

  it('renewDue: отменённая подписка истекает без списания', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    const sub = (await call('post', `/tiers/${basic.id}/subscribe`, fan)).body;
    await call('post', `/subscriptions/${sub.id}/cancel`, fan);
    const before = payments.charges.length;
    const res = await app
      .get(SubscriptionsService)
      .renewDue(new Date(new Date(sub.currentPeriodEnd).getTime() + 1));
    expect(res).toEqual({ renewed: 0, pastDue: 0, expired: 1 });
    expect(payments.charges.length).toBe(before);
  });
});
