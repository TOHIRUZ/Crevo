import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  PUSH_SENDER,
  type PushMessage,
  type PushSender,
  type PushTicket,
} from '../src/notifications/push.sender.js';
import { FakeCardGateway } from '../src/payments/fake.gateway.js';
import { PAYMENT_GATEWAYS, type GatewayMap } from '../src/payments/gateway.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RetentionService } from '../src/retention/retention.service.js';
import { SubscriptionsService } from '../src/subscriptions/subscriptions.service.js';
import { truncate } from './truncate.js';

class FakePush implements PushSender {
  sent: PushMessage[] = [];
  send(messages: PushMessage[]): Promise<PushTicket[]> {
    this.sent.push(...messages);
    return Promise.resolve(messages.map(() => ({ status: 'ok' as const })));
  }
}

const DAY = 86_400_000;
const payme = new FakeCardGateway('payme');
const gateways: GatewayMap = new Map([
  ['payme', payme],
  ['click', new FakeCardGateway('click')],
]);
const push = new FakePush();
let app: INestApplication<App>;
let db: PrismaService;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PAYMENT_GATEWAYS)
    .useValue(gateways)
    .overrideProvider(PUSH_SENDER)
    .useValue(push)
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
    'TRUNCATE "SubscriptionReminder", "PushDevice", "PromoRedemption", "PromoCode", "SubscriptionEvent", "LedgerEntry", "Payment", "PaymentMethod", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
  push.sent = [];
  payme.failNext = false;
});

async function call(
  method: 'get' | 'post' | 'put' | 'patch' | 'delete',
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

async function card(fan: string, last4 = '0001') {
  const c = await call('post', '/me/payment-methods', fan, {
    provider: 'payme',
    number: `860012345678${last4}`,
    expire: '0329',
  });
  await call('post', `/me/payment-methods/${c.body.id}/verify`, fan, {
    code: '666666',
  });
  return c.body.id as string;
}

/** Автор с тарифом 30 000 сум и подписчик с телефоном. */
async function setup(trialDays = 0) {
  const author = await register('author@example.com');
  await call('post', '/creators', author, {
    handle: 'anna',
    displayName: 'Анна',
  });
  const tier = await call('post', '/creators/me/tiers', author, {
    title: 'Basic',
    priceMonthlyTiyin: 3_000_000,
    level: 1,
    trialDays,
  });
  const fan = await register('fan@example.com');
  await call('post', '/me/push-devices', fan, {
    token: 'ExponentPushToken[fan]',
    platform: 'ios',
  });
  const cardId = await card(fan);
  const sub = await call('post', `/tiers/${tier.body.id}/subscribe`, fan, {
    paymentMethodId: cardId,
  });
  expect(sub.status).toBe(201);
  return {
    author,
    fan,
    cardId,
    tierId: tier.body.id as string,
    subId: sub.body.subscription.id as string,
  };
}

const load = (id: string) =>
  db.subscription.findUniqueOrThrow({ where: { id } });
const patch = (id: string, data: object) =>
  db.subscription.update({ where: { id }, data });
const renew = (at = new Date()) => app.get(SubscriptionsService).renewDue(at);
const remind = (at: Date) => app.get(RetentionService).sendDue(at);
/** Полдень по Ташкенту через столько-то дней: время, когда напоминания рассылаются. */
const noon = (days = 0) => {
  const d = new Date(Date.now() + days * DAY);
  d.setUTCHours(7, 0, 0, 0);
  return d;
};

/** Период закончился, списание не прошло: подписка в льготном периоде. */
async function failRenewal(subId: string) {
  await patch(subId, { currentPeriodEnd: new Date(Date.now() - 60_000) });
  payme.failNext = true;
  expect(await renew()).toMatchObject({ pastDue: 1 });
}

describe('повтор неудачной оплаты', () => {
  it('подписчик платит другой картой сам, период идёт от конца прошлого', async () => {
    const { fan, cardId, subId } = await setup();
    expect(
      (
        await call('post', `/subscriptions/${subId}/retry`, fan, {
          paymentMethodId: cardId,
        })
      ).body.error,
    ).toBe('nothing_to_retry');

    await failRenewal(subId);
    const end = (await load(subId)).currentPeriodEnd;
    // Карта с отказом: 402, подписка остаётся в льготном периоде.
    const bad = await call('post', `/subscriptions/${subId}/retry`, fan, {
      paymentMethodId: await card(fan, '0002'),
    });
    expect([bad.status, bad.body.error]).toEqual([402, 'payment_failed']);
    expect((await load(subId)).status).toBe('past_due');

    const good = await card(fan, '0007');
    const ok = await call('post', `/subscriptions/${subId}/retry`, fan, {
      paymentMethodId: good,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.payment).toMatchObject({
      status: 'succeeded',
      amountTiyin: 3_000_000,
    });
    const sub = await load(subId);
    expect(sub.status).toBe('active');
    expect(sub.paymentMethodId).toBe(good);
    expect(sub.currentPeriodStart).toEqual(end);
    // Автоматическое продление больше ничего не списывает.
    const charges = payme.charges.length;
    await renew();
    expect(payme.charges.length).toBe(charges);
  });

  it('cron и ручная оплата одновременно списывают один раз', async () => {
    const { fan, cardId, subId } = await setup();
    await failRenewal(subId);
    const ok = () =>
      db.payment.count({ where: { kind: 'renewal', status: 'succeeded' } });
    const retry = () =>
      call('post', `/subscriptions/${subId}/retry`, fan, {
        paymentMethodId: cardId,
      });
    await Promise.all([
      retry(),
      renew(new Date(Date.now() + DAY)),
      retry(),
      renew(new Date(Date.now() + DAY)),
    ]);
    expect(await ok()).toBe(1);
  });

  it('автоповторы раз в сутки, после последнего подписка заканчивается вместе с доступом', async () => {
    const { subId } = await setup();
    const end = (await load(subId)).currentPeriodEnd.getTime();
    const statuses: string[] = [];
    const before = payme.charges.length;
    for (let hour = 0; hour <= 73; hour++) {
      payme.failNext = true;
      await renew(new Date(end + hour * 3_600_000));
      statuses.push((await load(subId)).status);
    }
    payme.failNext = false;
    expect(payme.charges.length - before).toBe(4);
    expect(statuses[71]).toBe('past_due');
    expect(statuses[72]).toBe('expired');
    expect((await load(subId)).endedAt).toEqual(new Date(end + 72 * 3_600_000));
  });

  it('не больше пяти списаний в сутки; чужую подписку не оплатить; отмена останавливает списания', async () => {
    const { author, fan, cardId, subId } = await setup();
    await failRenewal(subId);
    const bad = await card(fan, '0002');
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++)
      statuses.push(
        (
          await call('post', `/subscriptions/${subId}/retry`, fan, {
            paymentMethodId: bad,
          })
        ).status,
      );
    expect(statuses).toEqual([402, 402, 402, 402, 429]);
    expect(
      (
        await call('post', `/subscriptions/${subId}/retry`, author, {
          paymentMethodId: cardId,
        })
      ).status,
    ).toBe(404);

    await call('post', `/subscriptions/${subId}/cancel`, fan);
    const charges = payme.charges.length;
    await renew(new Date(Date.now() + DAY));
    expect(payme.charges.length).toBe(charges);
    expect((await load(subId)).status).toBe('expired');
  });
});

describe('напоминания', () => {
  it('об окончании отменённой подписки: один раз, днём, с уважением к выключателю', async () => {
    const { fan, subId } = await setup();
    await call('post', `/subscriptions/${subId}/cancel`, fan);
    expect((await load(subId)).canceledAt).not.toBeNull();
    const at = noon(3);
    await patch(subId, { currentPeriodEnd: new Date(at.getTime() + 2 * DAY) });

    const night = new Date(at);
    night.setUTCHours(20);
    expect(await remind(night)).toEqual({ reminders: 0 });
    await call('patch', '/me/notifications', fan, { push: false });
    expect(await remind(at)).toEqual({ reminders: 0 });
    await call('patch', '/me/notifications', fan, { push: true });
    const both = await Promise.all([remind(at), remind(at)]);
    expect(both[0].reminders + both[1].reminders).toBe(1);
    expect(push.sent).toHaveLength(1);
    expect(push.sent[0]).toMatchObject({
      to: 'ExponentPushToken[fan]',
      title: 'Анна',
      data: { type: 'subscription', open: 'subscriptions', handle: 'anna' },
    });
    expect(push.sent[0].body).toMatch(
      /^Подписка заканчивается, доступ открыт до \d+ [а-я]+\.$/,
    );
  });

  it('пробный период, неудачная оплата и конец подписки', async () => {
    const { subId } = await setup(7);
    const end = (await load(subId)).currentPeriodEnd;
    const day = (n: number) => {
      const d = new Date(end.getTime() + n * DAY);
      d.setUTCHours(7, 0, 0, 0);
      return d;
    };
    // Конец периода ровно в 06:00 UTC, чтобы шаги не зависели от времени запуска теста.
    const fixed = new Date(end);
    fixed.setUTCHours(6, 0, 0, 0);
    await patch(subId, { currentPeriodEnd: fixed, trialEndsAt: fixed });

    await remind(day(-3));
    expect(push.sent).toHaveLength(0);
    await remind(day(-1));
    expect(push.sent.at(-1)?.body).toContain('Пробный период заканчивается');
    for (const n of [0, 1, 2, 3]) {
      payme.failNext = true;
      await renew(day(n));
      await remind(day(n));
    }
    payme.failNext = false;
    expect(push.sent.slice(1).map((m) => m.body.split(/[.,]/)[0])).toEqual([
      'Не удалось продлить подписку',
      'Подписка так и не продлилась',
      'Подписка закончилась',
    ]);
    // Цен, скидок и призывов платить в пушах нет.
    for (const m of push.sent)
      expect(m.body).not.toMatch(/сум|скидк|%|оплатите/i);
  });

  it('через неделю после ухода: только если есть новые посты', async () => {
    const { author, subId } = await setup();
    await patch(subId, { status: 'expired', endedAt: new Date() });
    await remind(noon(8));
    expect(push.sent).toHaveLength(0);
    await call('post', '/posts', author, {
      title: 'Новое',
      body: 'текст',
      visibility: 'subscribers',
    });
    await remind(noon(8));
    expect(push.sent).toHaveLength(1);
    expect(push.sent[0]).toMatchObject({
      body: 'Новых публикаций, пока вас не было: 1.',
      data: { open: 'creator', handle: 'anna' },
    });
  });
});

describe('скидка ушедшим', () => {
  const quote = (tierId: string, token?: string) =>
    call('get', `/tiers/${tierId}/quote`, token);

  it('автор включает, ушедший видит плашку и платит со скидкой один раз', async () => {
    const { author, fan, cardId, tierId, subId } = await setup();
    expect(
      (await call('put', '/creators/me/winback', fan, { enabled: false }))
        .status,
    ).toBe(403);
    expect(
      (
        await call('put', '/creators/me/winback', author, {
          enabled: true,
          percentOff: 95,
          months: 1,
        })
      ).status,
    ).toBe(400);
    const set = await call('put', '/creators/me/winback', author, {
      enabled: true,
      percentOff: 30,
      months: 2,
    });
    expect(set.body).toEqual({
      offer: { percentOff: 30, months: 2 },
      eligible: 0,
      returned: 0,
    });
    // В списке промокодов её нет, ввести её как код нельзя.
    expect(
      (await call('get', '/creators/me/promo-codes', author)).body,
    ).toEqual([]);
    const { code } = await db.promoCode.findFirstOrThrow();
    expect(
      (await call('get', `/tiers/${tierId}/quote?promo=${code}`, fan)).body
        .error,
    ).toBe('promo_invalid');

    // Сразу после ухода и слишком поздно скидки нет.
    for (const days of [1, 34]) {
      await patch(subId, {
        status: 'expired',
        endedAt: new Date(Date.now() - days * DAY),
      });
      expect((await quote(tierId, fan)).body.promo).toBeNull();
    }
    await patch(subId, { endedAt: new Date(Date.now() - 4 * DAY) });
    expect((await quote(tierId, fan)).body).toMatchObject({
      promo: { code: null, percentOff: 30, months: 2 },
      firstChargeTiyin: 2_100_000,
    });
    expect((await quote(tierId)).body.promo).toBeNull();
    expect(
      (await call('get', '/me/subscription-notices', fan)).body,
    ).toMatchObject([
      { kind: 'winback', offer: { percentOff: 30, months: 2 } },
    ]);
    expect(
      (await call('get', '/creators/me/winback', author)).body.eligible,
    ).toBe(1);

    const back = await call('post', `/tiers/${tierId}/subscribe`, fan, {
      paymentMethodId: cardId,
      winback: true,
    });
    expect(back.body.payment.amountTiyin).toBe(2_100_000);
    let sub = await load(subId);
    expect(sub).toMatchObject({
      status: 'active',
      endedAt: null,
      promoPaymentsLeft: 1,
    });
    // Автор меняет скидку: у вернувшегося остаётся прежняя, второй раз она не положена.
    await call('put', '/creators/me/winback', author, {
      enabled: true,
      percentOff: 50,
      months: 1,
    });
    await renew(new Date(sub.currentPeriodEnd.getTime() + 1000));
    sub = await load(subId);
    await renew(new Date(sub.currentPeriodEnd.getTime() + 1000));
    expect(
      (
        await db.payment.findMany({
          where: { kind: 'renewal' },
          orderBy: { createdAt: 'asc' },
        })
      ).map((p) => p.amountTiyin),
    ).toEqual([2_100_000, 3_000_000]);
    await patch(subId, {
      status: 'expired',
      endedAt: new Date(Date.now() - 4 * DAY),
    });
    expect((await quote(tierId, fan)).body.promo).toBeNull();
    expect((await call('get', '/creators/me/winback', author)).body).toEqual({
      offer: { percentOff: 50, months: 1 },
      eligible: 0,
      returned: 1,
    });
  });

  it('автор выключил скидку, пока подписчик оформлял: полную цену молча не списываем', async () => {
    const { author, fan, cardId, tierId, subId } = await setup();
    await call('put', '/creators/me/winback', author, {
      enabled: true,
      percentOff: 30,
      months: 1,
    });
    await patch(subId, {
      status: 'expired',
      endedAt: new Date(Date.now() - 4 * DAY),
    });
    await call('put', '/creators/me/winback', author, { enabled: false });
    const charges = payme.charges.length;
    const res = await call('post', `/tiers/${tierId}/subscribe`, fan, {
      paymentMethodId: cardId,
      winback: true,
    });
    expect([res.status, res.body.error]).toEqual([400, 'winback_unavailable']);
    expect(payme.charges.length).toBe(charges);
  });

  it('плашки: неудачная оплата срочнее остального, у спокойной подписки их нет', async () => {
    const { fan, subId } = await setup();
    const notices = () => call('get', '/me/subscription-notices', fan);
    expect((await notices()).body).toEqual([]);
    await failRenewal(subId);
    const end = (await load(subId)).currentPeriodEnd.getTime();
    expect((await notices()).body).toMatchObject([
      {
        kind: 'payment_failed',
        subscriptionId: subId,
        creator: { handle: 'anna' },
        until: new Date(end + 3 * DAY).toISOString(),
        offer: null,
      },
    ]);
  });
});
