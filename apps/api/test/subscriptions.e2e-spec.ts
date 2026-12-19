import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { postViewSchema } from '@crevo/shared';
import { AppModule } from '../src/app.module.js';
import { FakeCardGateway } from '../src/payments/fake.gateway.js';
import { PAYMENT_GATEWAYS, type GatewayMap } from '../src/payments/gateway.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';
import { SubscriptionsService } from '../src/subscriptions/subscriptions.service.js';

const DAY = 24 * 60 * 60 * 1000;
const payments = new FakeCardGateway('payme');
const clickFake = new FakeCardGateway('click');
const gateways: GatewayMap = new Map([
  ['payme', payments],
  ['click', clickFake],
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
    'TRUNCATE "Payment", "PaymentMethod", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
  payments.charges.length = 0;
  payments.failNext = false;
  payments.pendingNext = false;
  payments.checkResults.clear();
  cards.clear();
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

/** Привязать и подтвердить карту через тестовый шлюз, вернуть её id. */
async function addCard(
  token: string,
  number = '8600 1234 5678 0001',
  provider: 'payme' | 'click' = 'payme',
): Promise<string> {
  const added = await call('post', '/me/payment-methods', token, {
    provider,
    number,
    expire: '03/29',
  });
  expect(added.status).toBe(201);
  const verified = await call(
    'post',
    `/me/payment-methods/${added.body.id}/verify`,
    token,
    { code: '666666' },
  );
  expect(verified.body.verified).toBe(true);
  return added.body.id;
}

const cards = new Map<string, string>();

/** Оформить подписку картой пользователя (карта привязывается при первом вызове). */
async function subscribe(token: string, tierId: string) {
  let card = cards.get(token);
  if (!card) {
    card = await addCard(token);
    cards.set(token, card);
  }
  const res = await call('post', `/tiers/${tierId}/subscribe`, token, {
    paymentMethodId: card,
  });
  return { ...res, sub: res.body.subscription };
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

    expect((await subscribe(fan, basic.id)).status).toBe(201);
    expect((await call('get', `/posts/${subs.id}`, fan)).body).toMatchObject({
      locked: false,
      body: 'fans body',
    });
    expect((await call('get', `/posts/${vipPost.id}`, fan)).body).toMatchObject(
      { locked: true, accessReason: 'higher_tier_required' },
    );

    const upgraded = await subscribe(fan, vip.id);
    expect(upgraded.sub.tier.title).toBe('VIP');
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

describe('страница автора и лента', () => {
  it('профиль: гость без viewer, подписчик видит свою подписку, автор isOwner', async () => {
    const c = await setupCreator();
    const guest = await call('get', '/creators/anna_blog');
    expect(guest.body.viewer).toBeNull();
    expect(guest.body.userId).toBeUndefined();

    const fan = await register('fan@example.com');
    let view = await call('get', '/creators/anna_blog', fan);
    expect(view.body.viewer).toEqual({ isOwner: false, subscription: null });
    await subscribe(fan, c.basic.id);
    view = await call('get', '/creators/anna_blog', fan);
    expect(view.body.viewer.subscription.tier).toMatchObject({
      id: c.basic.id,
      level: 1,
    });
    expect(view.body.subscriberCount).toBe(1);
    const own = await call('get', '/creators/anna_blog', c.token);
    expect(own.body.viewer.isOwner).toBe(true);
  });

  it('лента: только подписки, тариф выше закрыт, без черновиков, с автором', async () => {
    const c = await setupCreator();
    await call('post', '/posts', c.token, {
      title: 'Draft',
      body: 'x',
      draft: true,
    });
    const other = await register('other@example.com');
    await call('post', '/creators', other, {
      handle: 'other',
      displayName: 'O',
    });
    await call('post', '/posts', other, {
      title: 'Not followed',
      body: 'x',
      visibility: 'public',
    });

    const fan = await register('fan@example.com');
    expect((await call('get', '/me/feed')).status).toBe(401);
    expect((await call('get', '/me/feed', fan)).body).toEqual({
      items: [],
      nextCursor: null,
    });

    await subscribe(fan, c.basic.id);
    const feed = await call('get', '/me/feed', fan);
    expect(feed.status).toBe(200);
    const titles = feed.body.items.map((p: { title: string }) => p.title);
    expect(titles.sort()).toEqual(['For fans', 'Hello', 'VIP']);
    for (const item of feed.body.items) {
      const { creator, ...post } = item;
      expect(postViewSchema.safeParse(post).success).toBe(true);
      expect(creator).toMatchObject({
        handle: 'anna_blog',
        displayName: 'Anna',
      });
    }
    const vip = feed.body.items.find(
      (p: { title: string }) => p.title === 'VIP',
    );
    expect(vip).toMatchObject({
      locked: true,
      body: null,
      accessReason: 'higher_tier_required',
    });
    const fans = feed.body.items.find(
      (p: { title: string }) => p.title === 'For fans',
    );
    expect(fans).toMatchObject({ locked: false, body: 'fans body' });

    const page1 = await call('get', '/me/feed?limit=2', fan);
    expect(page1.body.items).toHaveLength(2);
    const page2 = await call(
      'get',
      `/me/feed?limit=2&cursor=${page1.body.nextCursor}`,
      fan,
    );
    expect(page2.body.items).toHaveLength(1);
    expect(page2.body.nextCursor).toBeNull();

    // Истёкшая подписка убирает автора из ленты.
    await db.subscription.updateMany({ data: { status: 'expired' } });
    expect((await call('get', '/me/feed', fan)).body.items).toHaveLength(0);
  });
});

describe('подписки', () => {
  it('нельзя подписаться на себя и дважды на тот же тариф', async () => {
    const { token, basic } = await setupCreator();
    expect((await subscribe(token, basic.id)).status).toBe(400);
    const fan = await register('fan@example.com');
    await subscribe(fan, basic.id);
    expect((await subscribe(fan, basic.id)).status).toBe(409);
  });

  it('неудачная оплата не создаёт подписку', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    payments.failNext = true;
    const res = await subscribe(fan, basic.id);
    expect(res.status).toBe(402);
    expect(res.body.error).toBe('payment_failed');
    expect(await db.subscription.count()).toBe(0);
  });

  it('отмена сохраняет доступ до конца периода, возобновление работает, чужую подписку не тронуть', async () => {
    const { basic, subs } = await setupCreator();
    const fan = await register('fan@example.com');
    const sub = (await subscribe(fan, basic.id)).sub;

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
    const sub = (await subscribe(fan, basic.id)).sub;
    const service = app.get(SubscriptionsService);
    const end = new Date(sub.currentPeriodEnd);

    expect(
      await service.renewDue(new Date(end.getTime() + 1000)),
    ).toMatchObject({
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

    expect((await subscribe(fan, basic.id)).sub.status).toBe('active');
  });

  it('renewDue: отменённая подписка истекает без списания', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    const sub = (await subscribe(fan, basic.id)).sub;
    await call('post', `/subscriptions/${sub.id}/cancel`, fan);
    const before = payments.charges.length;
    const res = await app
      .get(SubscriptionsService)
      .renewDue(new Date(new Date(sub.currentPeriodEnd).getTime() + 1));
    expect(res).toMatchObject({ renewed: 0, pastDue: 0, expired: 1 });
    expect(payments.charges.length).toBe(before);
  });
});

describe('оплата картой (Payme, Click)', () => {
  it('доступные провайдеры: без ключей работают тестовые шлюзы', async () => {
    const res = await call('get', '/payments/providers');
    expect(res.body).toEqual([
      { provider: 'payme', live: false },
      { provider: 'click', live: false },
    ]);
  });

  it('привязка карты: код из SMS, маска без токена, чужую карту не использовать', async () => {
    const fan = await register('fan@example.com');
    const bad = await call('post', '/me/payment-methods', fan, {
      provider: 'click',
      number: '1234',
      expire: '0329',
    });
    expect(bad.status).toBe(400);

    const added = await call('post', '/me/payment-methods', fan, {
      provider: 'click',
      number: '8600 1111 2222 3333',
      expire: '0329',
    });
    expect(added.body).toMatchObject({ verified: false, provider: 'click' });
    expect(added.body.token).toBeUndefined();
    expect((await call('get', '/me/payment-methods', fan)).body).toHaveLength(
      0,
    );

    const wrong = await call(
      'post',
      `/me/payment-methods/${added.body.id}/verify`,
      fan,
      { code: '111111' },
    );
    expect(wrong.status).toBe(422);
    expect(wrong.body.error).toBe('invalid_code');

    const ok = await call(
      'post',
      `/me/payment-methods/${added.body.id}/verify`,
      fan,
      { code: '666666' },
    );
    expect(ok.body).toMatchObject({
      verified: true,
      cardMask: '8600 **** **** 3333',
    });
    const list = (await call('get', '/me/payment-methods', fan)).body;
    expect(list).toHaveLength(1);
    expect(list[0].token).toBeUndefined();

    const { basic } = await setupCreator();
    const stranger = await register('stranger@example.com');
    const res = await call('post', `/tiers/${basic.id}/subscribe`, stranger, {
      paymentMethodId: added.body.id,
    });
    expect(res.status).toBe(404);
  });

  it('неподтверждённой картой платить нельзя', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    const added = await call('post', '/me/payment-methods', fan, {
      provider: 'payme',
      number: '8600123456780001',
      expire: '0329',
    });
    const res = await call('post', `/tiers/${basic.id}/subscribe`, fan, {
      paymentMethodId: added.body.id,
    });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('card_not_verified');
  });

  it('оплата через Click: сумма и описание, платёж в истории', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    const card = await addCard(fan, '8600 1234 5678 0009', 'click');
    const res = await call('post', `/tiers/${basic.id}/subscribe`, fan, {
      paymentMethodId: card,
    });
    expect(res.status).toBe(201);
    expect(res.body.payment).toMatchObject({
      status: 'succeeded',
      provider: 'click',
      amountTiyin: 3_000_000,
    });
    expect(res.body.subscription).toMatchObject({
      status: 'active',
      provider: 'click',
      paymentMethodId: card,
    });
    expect(clickFake.charges.at(-1)?.description).toBe(
      'Crevo: подписка на Anna, тариф «Basic», 30 000 сум',
    );
    const history = (await call('get', '/me/payments', fan)).body;
    expect(history).toHaveLength(1);
    expect(history[0].subscriptionId).toBe(res.body.subscription.id);
  });

  it('отказ банка: 402, платёж failed, подписки нет', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    const card = await addCard(fan, '8600 1234 5678 0002');
    const res = await call('post', `/tiers/${basic.id}/subscribe`, fan, {
      paymentMethodId: card,
    });
    expect(res.status).toBe(402);
    expect(res.body.message).toBe('card_declined');
    expect(await db.subscription.count()).toBe(0);
    expect(await db.payment.findFirst()).toMatchObject({ status: 'failed' });
  });

  it('ответ провайдера не окончательный: pending, затем сверка активирует подписку', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    payments.pendingNext = true;
    const res = await subscribe(fan, basic.id);
    expect(res.status).toBe(201);
    expect(res.body.payment.status).toBe('pending');
    expect(res.sub).toBeNull();

    // Пока платёж в обработке, второй раз не списываем.
    expect((await subscribe(fan, basic.id)).body.error).toBe(
      'payment_in_progress',
    );

    const checked = await call('get', `/payments/${res.body.payment.id}`, fan);
    expect(checked.body.payment.status).toBe('succeeded');
    expect(checked.body.subscription.status).toBe('active');
    const stranger = await register('stranger@example.com');
    expect(
      (await call('get', `/payments/${res.body.payment.id}`, stranger)).status,
    ).toBe(404);
  });

  it('renewDue сверяет зависший pending-платёж продления', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    const sub = (await subscribe(fan, basic.id)).sub;
    const service = app.get(SubscriptionsService);
    const end = new Date(sub.currentPeriodEnd);

    payments.pendingNext = true;
    expect(
      await service.renewDue(new Date(end.getTime() + 1000)),
    ).toMatchObject({ pending: 1, renewed: 0 });
    // Через час: платёж сверен (прошёл), подписка продлена, повторного списания нет.
    const charges = payments.charges.length;
    const later = await service.renewDue(new Date(end.getTime() + 3_600_000));
    expect(later).toMatchObject({ reconciled: 1, renewed: 0 });
    expect(payments.charges.length).toBe(charges);
    const renewed = await db.subscription.findUniqueOrThrow({
      where: { id: sub.id },
    });
    expect(renewed.status).toBe('active');
    expect(renewed.currentPeriodStart.toISOString()).toBe(end.toISOString());
  });

  it('продление не списывает дважды: параллельный запуск и повтор в тот же день', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    const sub = (await subscribe(fan, basic.id)).sub;
    const service = app.get(SubscriptionsService);
    const at = new Date(new Date(sub.currentPeriodEnd).getTime() + 1000);
    const before = payments.charges.length;

    payments.failNext = true;
    await Promise.all([service.renewDue(at), service.renewDue(at)]);
    expect(payments.charges.length).toBe(before + 1);
    // Повтор позже в тот же день по UTC (раньше «+1 час» после 23:00 UTC переходил на следующий день).
    const laterSameDay = new Date(at);
    laterSameDay.setUTCHours(23, 59, 59, 999);
    await service.renewDue(laterSameDay);
    expect(payments.charges.length).toBe(before + 1);
    expect(
      (await db.subscription.findUniqueOrThrow({ where: { id: sub.id } }))
        .status,
    ).toBe('past_due');
  });

  it('удалённая карта: продление не проходит, новая карта спасает подписку', async () => {
    const { basic } = await setupCreator();
    const fan = await register('fan@example.com');
    const sub = (await subscribe(fan, basic.id)).sub;
    const service = app.get(SubscriptionsService);
    const end = new Date(sub.currentPeriodEnd);

    expect(
      (await call('delete', `/me/payment-methods/${sub.paymentMethodId}`, fan))
        .status,
    ).toBe(200);
    expect(
      (await service.renewDue(new Date(end.getTime() + 1000))).pastDue,
    ).toBe(1);
    expect(
      await db.payment.findFirst({ where: { kind: 'renewal' } }),
    ).toMatchObject({ status: 'failed', error: 'no_payment_method' });

    const card = await addCard(fan, '8600 9999 8888 0007', 'click');
    const changed = await call(
      'post',
      `/subscriptions/${sub.id}/payment-method`,
      fan,
      { paymentMethodId: card },
    );
    expect(changed.body).toMatchObject({
      provider: 'click',
      paymentMethodId: card,
    });
    expect(
      (await service.renewDue(new Date(end.getTime() + DAY))).renewed,
    ).toBe(1);
  });
});
