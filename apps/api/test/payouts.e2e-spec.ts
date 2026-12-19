import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { EARNINGS_CONFIG } from '../src/domain/earnings.js';
import { FakeCardGateway } from '../src/payments/fake.gateway.js';
import { PAYMENT_GATEWAYS, type GatewayMap } from '../src/payments/gateway.js';
import { FakePayoutProvider } from '../src/payouts/fake.provider.js';
import { PayoutsService } from '../src/payouts/payouts.service.js';
import { PAYOUT_PROVIDER } from '../src/payouts/provider.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';
import { SubscriptionsService } from '../src/subscriptions/subscriptions.service.js';

const payme = new FakeCardGateway('payme');
const gateways: GatewayMap = new Map([
  ['payme', payme],
  ['click', new FakeCardGateway('click')],
]);
const provider = new FakePayoutProvider();
// 10% комиссии, 7 дней защитного срока, минимум 10 000 сум.
const config = { feeBps: 1000, holdDays: 7, minPayoutTiyin: 1_000_000 };

let app: INestApplication<App>;
let db: PrismaService;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PAYMENT_GATEWAYS)
    .useValue(gateways)
    .overrideProvider(PAYOUT_PROVIDER)
    .useValue(provider)
    .overrideProvider(EARNINGS_CONFIG)
    .useValue(config)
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
    'TRUNCATE "LedgerEntry", "Payout", "PayoutCard", "Payment", "PaymentMethod", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
  provider.sent.length = 0;
  provider.failNext = false;
  provider.processingNext = false;
  provider.checkResults.clear();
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
    displayName: email.split('@')[0],
  });
  expect(res.status).toBe(201);
  return res.body.token;
}

/** Автор с тарифом 30 000 сум и подписчик, оплативший его. */
async function setup(subscribers = 1) {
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
  for (let i = 0; i < subscribers; i++) {
    const fan = await register(`fan${i}@example.com`);
    const card = await call('post', '/me/payment-methods', fan, {
      provider: 'payme',
      number: '8600123456780001',
      expire: '0329',
    });
    await call('post', `/me/payment-methods/${card.body.id}/verify`, fan, {
      code: '666666',
    });
    const sub = await call('post', `/tiers/${tier.id}/subscribe`, fan, {
      paymentMethodId: card.body.id,
    });
    expect(sub.status).toBe(201);
  }
  return { author, tier };
}

/** Перевести время начислений на 8 дней назад: защитный срок прошёл. */
const releaseHold = () =>
  db.$executeRawUnsafe(
    `UPDATE "LedgerEntry" SET "availableAt" = now() - interval '1 day' WHERE "kind" = 'earning'`,
  );

async function addPayoutCard(token: string, number = '9860 1234 5678 0001') {
  const res = await call('post', '/creators/me/payout-cards', token, {
    number,
  });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

async function admin() {
  const token = await register('admin@example.com');
  await db.user.update({
    where: { email: 'admin@example.com' },
    data: { role: 'admin' },
  });
  return token;
}

describe('доходы автора', () => {
  it('с каждого платежа: комиссия 10%, остальное автору, доступно после защитного срока', async () => {
    const { author } = await setup(2);
    const e = (await call('get', '/creators/me/earnings', author)).body;
    expect(e.lifetime).toEqual({
      grossTiyin: 6_000_000,
      feeTiyin: 600_000,
      netTiyin: 5_400_000,
      payments: 2,
    });
    expect(e.balance).toEqual({
      availableTiyin: 0,
      pendingTiyin: 5_400_000,
      inPayoutTiyin: 0,
      paidOutTiyin: 0,
    });
    expect(e.monthly).toHaveLength(1);
    expect(e.monthly[0]).toMatchObject({ netTiyin: 5_400_000, payments: 2 });
    expect(e.recent[0]).toMatchObject({
      grossTiyin: 3_000_000,
      feeTiyin: 300_000,
      netTiyin: 2_700_000,
      tierTitle: 'Basic',
      kind: 'initial',
    });
    expect(e.rules).toEqual({
      feePercent: 10,
      holdDays: 7,
      minPayoutTiyin: 1_000_000,
      providerLive: false,
    });

    await releaseHold();
    const after = (await call('get', '/creators/me/earnings', author)).body;
    expect(after.balance.availableTiyin).toBe(5_400_000);
    expect(after.balance.pendingTiyin).toBe(0);
  });

  it('продление тоже начисляет доход, неудачный платёж нет', async () => {
    const { author } = await setup(1);
    const subs = app.get(SubscriptionsService);
    const sub = await db.subscription.findFirstOrThrow();
    await subs.renewDue(new Date(sub.currentPeriodEnd.getTime() + 1000));
    payme.failNext = true;
    const sub2 = await db.subscription.findFirstOrThrow();
    await subs.renewDue(new Date(sub2.currentPeriodEnd.getTime() + 1000));
    const e = (await call('get', '/creators/me/earnings', author)).body;
    expect(e.lifetime.payments).toBe(2);
    expect(e.lifetime.netTiyin).toBe(5_400_000);
  });

  it('не автору кабинет недоступен', async () => {
    const fan = await register('x@example.com');
    expect((await call('get', '/creators/me/earnings', fan)).body.error).toBe(
      'not_a_creator',
    );
  });
});

describe('карты для выплат', () => {
  it('Uzcard и Humo принимаем, остальные нет; номер не храним', async () => {
    const { author } = await setup(0);
    const humo = await call('post', '/creators/me/payout-cards', author, {
      number: '9860 1234 5678 0001',
    });
    expect(humo.body).toMatchObject({
      brand: 'humo',
      cardMask: '9860 **** **** 0001',
      holderName: 'TEST CARDHOLDER',
    });
    expect(humo.body.token).toBeUndefined();
    const visa = await call('post', '/creators/me/payout-cards', author, {
      number: '4111 1111 1111 1111',
    });
    expect(visa.status).toBe(400);
    const missing = await call('post', '/creators/me/payout-cards', author, {
      number: '8600 1234 5678 0000',
    });
    expect(missing.status).toBe(422);
    expect(missing.body.error).toBe('card_not_found');

    expect(
      (await call('get', '/creators/me/payout-cards', author)).body,
    ).toHaveLength(1);
    await call('delete', `/creators/me/payout-cards/${humo.body.id}`, author);
    expect(
      (await call('get', '/creators/me/payout-cards', author)).body,
    ).toHaveLength(0);
  });
});

describe('заявки на выплату', () => {
  it('заявка резервирует деньги, админ одобряет, деньги уходят на карту', async () => {
    const { author } = await setup(1);
    await releaseHold();
    const card = await addPayoutCard(author);

    const tooMuch = await call('post', '/creators/me/payouts', author, {
      amountTiyin: 2_700_001,
      payoutCardId: card,
    });
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.error).toBe('insufficient_balance');
    const tooLittle = await call('post', '/creators/me/payouts', author, {
      amountTiyin: 999_999,
      payoutCardId: card,
    });
    expect(tooLittle.body.error).toBe('below_minimum');

    const req = await call('post', '/creators/me/payouts', author, {
      amountTiyin: 2_000_000,
      payoutCardId: card,
    });
    expect(req.status).toBe(201);
    expect(req.body).toMatchObject({
      status: 'requested',
      cardMask: '9860 **** **** 0001',
    });

    let e = (await call('get', '/creators/me/earnings', author)).body;
    expect(e.balance).toMatchObject({
      availableTiyin: 700_000,
      inPayoutTiyin: 2_000_000,
    });

    // Вторая заявка, пока первая открыта, не проходит.
    const second = await call('post', '/creators/me/payouts', author, {
      amountTiyin: 1_000_000,
      payoutCardId: card,
    });
    expect(second.status).toBe(409);

    // Автору одобрять нельзя.
    expect(
      (await call('post', `/admin/payouts/${req.body.id}/approve`, author))
        .status,
    ).toBe(403);
    expect((await call('get', '/admin/payouts', author)).status).toBe(403);

    const adm = await admin();
    const list = await call('get', '/admin/payouts?status=requested', adm);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].creator).toMatchObject({
      handle: 'anna',
      email: 'author@example.com',
    });

    const ok = await call('post', `/admin/payouts/${req.body.id}/approve`, adm);
    expect(ok.status).toBe(201);
    expect(ok.body.status).toBe('paid');
    expect(provider.sent).toHaveLength(1);
    expect(provider.sent[0].amountTiyin).toBe(2_000_000);

    // Повторное одобрение не отправляет деньги второй раз.
    expect(
      (await call('post', `/admin/payouts/${req.body.id}/approve`, adm)).status,
    ).toBe(409);
    expect(provider.sent).toHaveLength(1);

    e = (await call('get', '/creators/me/earnings', author)).body;
    expect(e.balance).toMatchObject({
      availableTiyin: 700_000,
      inPayoutTiyin: 0,
      paidOutTiyin: 2_000_000,
    });
  });

  it('отклонение и отмена возвращают деньги на баланс', async () => {
    const { author } = await setup(1);
    await releaseHold();
    const card = await addPayoutCard(author);
    const adm = await admin();

    const p1 = (
      await call('post', '/creators/me/payouts', author, {
        amountTiyin: 2_700_000,
        payoutCardId: card,
      })
    ).body;
    const rej = await call('post', `/admin/payouts/${p1.id}/reject`, adm, {
      reason: 'Карта не на имя автора',
    });
    expect(rej.body).toMatchObject({
      status: 'rejected',
      rejectReason: 'Карта не на имя автора',
    });
    expect(
      (await call('get', '/creators/me/earnings', author)).body.balance
        .availableTiyin,
    ).toBe(2_700_000);

    const p2 = (
      await call('post', '/creators/me/payouts', author, {
        amountTiyin: 1_000_000,
        payoutCardId: card,
      })
    ).body;
    const canceled = await call(
      'post',
      `/creators/me/payouts/${p2.id}/cancel`,
      author,
    );
    expect(canceled.body.status).toBe('canceled');
    expect(
      (await call('post', `/creators/me/payouts/${p2.id}/cancel`, author))
        .status,
    ).toBe(409);
    expect(
      (await call('get', '/creators/me/earnings', author)).body.balance
        .availableTiyin,
    ).toBe(2_700_000);
    expect(
      (await call('get', '/creators/me/payouts', author)).body,
    ).toHaveLength(2);
  });

  it('провайдер отказал: статус failed, деньги вернулись', async () => {
    const { author } = await setup(1);
    await releaseHold();
    const card = await addPayoutCard(author, '8600 1234 5678 0002');
    const adm = await admin();
    const p = (
      await call('post', '/creators/me/payouts', author, {
        amountTiyin: 2_000_000,
        payoutCardId: card,
      })
    ).body;
    const res = await call('post', `/admin/payouts/${p.id}/approve`, adm);
    expect(res.body).toMatchObject({
      status: 'failed',
      error: 'card_declined',
    });
    expect(
      (await call('get', '/creators/me/earnings', author)).body.balance
        .availableTiyin,
    ).toBe(2_700_000);
  });

  it('ответ провайдера не окончательный: сверка позже доводит выплату', async () => {
    const { author } = await setup(1);
    await releaseHold();
    const card = await addPayoutCard(author);
    const adm = await admin();
    const p = (
      await call('post', '/creators/me/payouts', author, {
        amountTiyin: 2_000_000,
        payoutCardId: card,
      })
    ).body;
    provider.processingNext = true;
    expect(
      (await call('post', `/admin/payouts/${p.id}/approve`, adm)).body.status,
    ).toBe('processing');

    const svc = app.get(PayoutsService);
    expect(await svc.reconcile(new Date())).toEqual({
      paid: 0,
      failed: 0,
      processing: 0,
    }); // ещё рано
    provider.checkResults.set(p.id, {
      status: 'failed',
      error: 'timeout_rejected',
    });
    expect(
      await svc.reconcile(new Date(Date.now() + 10 * 60 * 1000)),
    ).toMatchObject({ failed: 1 });
    const after = (await call('get', '/creators/me/payouts', author)).body[0];
    expect(after).toMatchObject({
      status: 'failed',
      error: 'timeout_rejected',
    });
    expect(
      (await call('get', '/creators/me/earnings', author)).body.balance
        .availableTiyin,
    ).toBe(2_700_000);
  });

  it('две одновременные заявки не выводят одни деньги дважды', async () => {
    const { author } = await setup(1);
    await releaseHold();
    const card = await addPayoutCard(author);
    const results = await Promise.all(
      [1, 2, 3].map(() =>
        call('post', '/creators/me/payouts', author, {
          amountTiyin: 2_000_000,
          payoutCardId: card,
        }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
    const sum = await db.ledgerEntry.aggregate({ _sum: { amountTiyin: true } });
    expect(sum._sum.amountTiyin).toBe(700_000);
  });
});
