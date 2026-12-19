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
    'TRUNCATE "AdminAction", "Report", "ActivityDay", "Comment", "SubscriptionEvent", "WatchProgress", "LedgerEntry", "Payment", "PaymentMethod", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
});

type Method = 'get' | 'post' | 'put' | 'delete';
async function call(
  method: Method,
  url: string,
  token?: string,
  body?: object,
  headers: Record<string, string> = {},
) {
  let req = request(app.getHttpServer())[method](url);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  for (const [k, v] of Object.entries(headers)) req = req.set(k, v);
  const res = body ? await req.send(body) : await req;
  return { status: res.status, body: res.body, text: res.text, headers: res.headers };
}

async function register(email: string, headers: Record<string, string> = {}) {
  const res = await call(
    'post',
    '/auth/register',
    undefined,
    { email, password: 'password123', displayName: email.split('@')[0] },
    headers,
  );
  expect(res.status).toBe(201);
  return { token: res.body.token as string, id: res.body.user.id as string };
}

async function makeAdmin() {
  const a = await register('admin@example.com');
  await db.user.update({ where: { id: a.id }, data: { role: 'admin' } });
  return a.token;
}

async function setupCreator() {
  const author = await register('author@example.com');
  const creator = (
    await call('post', '/creators', author.token, {
      handle: 'anna',
      displayName: 'Anna',
    })
  ).body;
  const tier = (
    await call('post', '/creators/me/tiers', author.token, {
      title: 'Basic',
      priceMonthlyTiyin: 3_000_000,
      level: 1,
    })
  ).body;
  const post = (
    await call('post', '/posts', author.token, {
      title: 'Видео',
      body: 'текст',
      visibility: 'subscribers',
    })
  ).body;
  return { author, creator, tier, post };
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

const IOS = { 'X-Crevo-Client': 'ios', 'CF-IPCountry': 'UZ' };
const TV = { 'X-Crevo-Client': 'tv', 'CF-IPCountry': 'KZ' };

describe('админка: доступ', () => {
  it('только для роли admin', async () => {
    const fan = await register('fan@example.com');
    expect((await call('get', '/admin/analytics')).status).toBe(401);
    expect((await call('get', '/admin/analytics', fan.token)).status).toBe(403);
    expect((await call('get', '/admin/users', fan.token)).status).toBe(403);
    const admin = await makeAdmin();
    expect((await call('get', '/admin/analytics', admin)).status).toBe(200);
    expect(
      (await call('get', '/admin/analytics?from=2026-13-01', admin)).status,
    ).toBe(400);
  });
});

describe('аналитика платформы', () => {
  it('деньги, подписки, воронка, устройства, география, время просмотра, CSV', async () => {
    const admin = await makeAdmin();
    const { tier, post } = await setupCreator();
    const fan1 = await register('fan1@example.com', IOS);
    const fan2 = await register('fan2@example.com');
    await register('lurker@example.com', TV);
    await subscribe(fan1.token, tier.id);
    await subscribe(fan2.token, tier.id);

    // fan1 смотрит с iPhone: 0 → 30 → 60 секунд, потом перемотка на 500 (не считается).
    for (const positionSec of [0, 30, 60, 500])
      await call(
        'put',
        `/posts/${post.id}/progress`,
        fan1.token,
        { positionSec, durationSec: 600 },
        IOS,
      );
    // fan2 открыл с телевизора.
    await call('put', `/posts/${post.id}/progress`, fan2.token, { positionSec: 0 }, TV);
    const wp = await db.watchProgress.findUniqueOrThrow({
      where: { userId_postId: { userId: fan1.id, postId: post.id } },
    });
    expect(wp.watchedSec).toBe(60);
    expect(wp.client).toBe('ios');

    const res = await call('get', '/admin/analytics', admin);
    expect(res.status).toBe(200);
    const a = res.body;
    expect(a.days).toBe(30);
    expect(a.granularity).toBe('day');
    expect(a.series).toHaveLength(30);
    expect(a.kpis).toMatchObject({
      gmvTiyin: 6_000_000,
      feeTiyin: 600_000,
      creatorNetTiyin: 5_400_000,
      subscriptionTiyin: 6_000_000,
      successfulPayments: 2,
      payers: 2,
      newUsers: 5,
      newCreators: 1,
      newSubscriptions: 2,
      views: 2,
      watchSec: 60,
    });
    expect(a.series.at(-1).gmvTiyin).toBe(6_000_000);
    expect(a.snapshot).toMatchObject({
      mrrTiyin: 6_000_000,
      arpuTiyin: 3_000_000,
      payingSubscribers: 2,
      activeSubscriptions: 2,
      totalUsers: 5,
      totalCreators: 1,
      earningCreators: 1,
    });
    expect(a.snapshot.dau).toBeGreaterThanOrEqual(3);
    const regFunnel = Object.fromEntries(
      a.funnel.map((f: { key: string; users: number }) => [f.key, f.users]),
    );
    expect(regFunnel).toMatchObject({ registered: 5, card: 2, subscribed: 2, paid: 2, renewed: 0 });
    expect(a.cohorts.at(-1)).toMatchObject({ size: 2, retention: [1] });
    const ios = a.devices.find((d: { client: string }) => d.client === 'ios');
    expect(ios).toMatchObject({ signups: 1, views: 1, watchSec: 60 });
    expect(ios.activeUsers).toBe(1);
    const tv = a.devices.find((d: { client: string }) => d.client === 'tv');
    expect(tv).toMatchObject({ signups: 1, views: 1 });
    expect(a.geo).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ country: 'UZ', signups: 1 }),
        expect.objectContaining({ country: 'KZ', signups: 1 }),
      ]),
    );
    expect(a.topCreators[0]).toMatchObject({ handle: 'anna', gmvTiyin: 6_000_000, activeSubscriptions: 2 });
    expect(a.topPosts[0]).toMatchObject({ id: post.id, views: 2, watchSec: 60 });
    expect(a.heatmap.reduce((t: number, h: { views: number }) => t + h.views, 0)).toBe(2);

    // Год: по неделям.
    const year = await call('get', `/admin/analytics?from=2026-01-01&to=2026-12-31`, admin);
    expect(year.body.granularity).toBe('week');

    const csv = await call('get', '/admin/analytics/export/payments', admin);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text.startsWith('﻿createdAt;id;subscriber')).toBe(true);
    expect(csv.text).toContain('fan1@example.com');
    expect((await call('get', '/admin/analytics/export/nope', admin)).status).toBe(400);
  });
});

describe('модерация', () => {
  it('жалоба на комментарий: удаление, журнал; скрытие поста', async () => {
    const admin = await makeAdmin();
    const { author, tier, post } = await setupCreator();
    const fan = await register('fan@example.com');
    const troll = await register('troll@example.com');
    await subscribe(fan.token, tier.id);
    await subscribe(troll.token, tier.id);
    const comment = (
      await call('post', `/posts/${post.id}/comments`, troll.token, { body: 'купи крипту' })
    ).body;

    const rep = await call('post', '/reports', fan.token, {
      commentId: comment.id,
      reason: 'spam',
    });
    expect(rep.status).toBe(201);
    const again = await call('post', '/reports', fan.token, {
      commentId: comment.id,
      reason: 'spam',
    });
    expect(again.body).toMatchObject({ id: rep.body.id, duplicate: true });
    expect(
      (await call('post', '/reports', fan.token, { reason: 'spam' })).status,
    ).toBe(400);

    const open = await call('get', '/admin/reports', admin);
    expect(open.body.items).toHaveLength(1);
    expect(open.body.items[0].target).toMatchObject({ type: 'comment', text: 'купи крипту' });

    const done = await call('post', `/admin/reports/${rep.body.id}/resolve`, admin, {
      action: 'delete_comment',
    });
    expect(done.status).toBe(200);
    expect(await db.comment.count()).toBe(0);
    const closed = await db.report.findUniqueOrThrow({ where: { id: rep.body.id } });
    expect(closed).toMatchObject({ status: 'resolved', action: 'delete_comment', snapshot: 'купи крипту' });

    // Скрыть пост: подписчик его не видит, автор видит.
    expect(
      (await call('post', `/admin/posts/${post.id}/hide`, admin, { reason: 'нарушение' })).status,
    ).toBe(200);
    expect((await call('get', `/posts/${post.id}`, fan.token)).status).toBe(404);
    expect((await call('get', `/posts/${post.id}`, author.token)).status).toBe(200);
    expect((await call('get', '/me/feed', fan.token)).body.items).toHaveLength(0);
    await call('post', `/admin/posts/${post.id}/unhide`, admin);
    expect((await call('get', `/posts/${post.id}`, fan.token)).status).toBe(200);

    const audit = await call('get', '/admin/audit', admin);
    expect(audit.body.items.map((x: { action: string }) => x.action)).toEqual([
      'unhide_post',
      'hide_post',
      'delete_comment',
      'resolve_report',
    ]);
  });

  it('блокировка: вход закрыт, страница автора скрыта, подписки не продлеваются', async () => {
    const admin = await makeAdmin();
    const { author, tier } = await setupCreator();
    const fan = await register('fan@example.com');
    const subId = await subscribe(fan.token, tier.id);

    expect(
      (await call('post', `/admin/users/${author.id}/block`, admin, { reason: 'мошенник' })).status,
    ).toBe(200);
    expect((await call('get', '/me', author.token)).body.error).toBe('account_blocked');
    const login = await call('post', '/auth/login', undefined, {
      email: 'author@example.com',
      password: 'password123',
    });
    expect(login.body.error).toBe('account_blocked');
    expect((await call('get', '/creators/anna')).status).toBe(404);
    expect(await db.subscription.findUniqueOrThrow({ where: { id: subId } })).toMatchObject({
      status: 'canceled',
      cancelAtPeriodEnd: true,
    });
    const users = await call('get', '/admin/users?status=blocked', admin);
    expect(users.body.items.map((u: { email: string }) => u.email)).toEqual(['author@example.com']);

    // Админа заблокировать нельзя.
    const adminUser = await db.user.findFirstOrThrow({ where: { role: 'admin' } });
    expect(
      (await call('post', `/admin/users/${adminUser.id}/block`, admin, { reason: 'x' })).status,
    ).toBe(400);

    await call('post', `/admin/users/${author.id}/unblock`, admin);
    expect((await call('get', '/me', author.token)).status).toBe(200);
    expect((await call('get', '/creators/anna')).status).toBe(200);
    const posts = await db.post.findMany();
    expect(posts.every((p) => p.hiddenAt === null)).toBe(true);
  });

  it('списки для админа: авторы, посты, подписки, платежи, карточка пользователя', async () => {
    const admin = await makeAdmin();
    const { tier } = await setupCreator();
    const fan = await register('fan@example.com', IOS);
    await subscribe(fan.token, tier.id);
    const creators = await call('get', '/admin/creators?q=ann', admin);
    expect(creators.body.items[0]).toMatchObject({ handle: 'anna', gmvTiyin: 3_000_000, activeSubscriptions: 1 });
    expect((await call('get', '/admin/posts', admin)).body.total).toBe(1);
    expect((await call('get', '/admin/subscriptions?status=active', admin)).body.total).toBe(1);
    const pays = await call('get', '/admin/payments?kind=initial', admin);
    expect(pays.body).toMatchObject({ total: 1, succeededSumTiyin: 3_000_000 });
    const card = await call('get', `/admin/users/${fan.id}`, admin);
    expect(card.body).toMatchObject({ signupClient: 'ios', signupCountry: 'UZ', paidTiyin: 3_000_000 });
    expect(card.body.subscriptions).toHaveLength(1);
  });
});
