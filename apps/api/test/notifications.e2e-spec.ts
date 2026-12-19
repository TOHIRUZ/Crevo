import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import {
  PUSH_SENDER,
  type PushMessage,
  type PushSender,
  type PushTicket,
} from '../src/notifications/push.sender.js';
import { FakeCardGateway } from '../src/payments/fake.gateway.js';
import { PAYMENT_GATEWAYS, type GatewayMap } from '../src/payments/gateway.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';

/** Вместо Expo Push: запоминаем сообщения; токены из dead отвечают DeviceNotRegistered. */
class FakePush implements PushSender {
  sent: PushMessage[] = [];
  dead = new Set<string>();
  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    this.sent.push(...messages);
    return messages.map((m) =>
      this.dead.has(m.to)
        ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
        : { status: 'ok', id: 't' },
    );
  }
}

const gateways: GatewayMap = new Map([
  ['payme', new FakeCardGateway('payme')],
  ['click', new FakeCardGateway('click')],
]);
const push = new FakePush();
let app: INestApplication<App>;
let db: PrismaService;
let notifications: NotificationsService;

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
  notifications = app.get(NotificationsService);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await truncate(
    db,
    'TRUNCATE "PushDevice", "WatchProgress", "WatchLater", "Comment", "PostReaction", "LedgerEntry", "Payout", "PayoutCard", "Payment", "PaymentMethod", "Media", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
  push.sent = [];
  push.dead.clear();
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

async function register(email: string, displayName = email): Promise<string> {
  const res = await call('post', '/auth/register', undefined, {
    email,
    password: 'password123',
    displayName,
  });
  expect(res.status).toBe(201);
  return res.body.token;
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
  const sub = await call('post', `/tiers/${tierId}/subscribe`, token, {
    paymentMethodId: card.body.id,
  });
  expect(sub.body.subscription.status).toBe('active');
}

/** Ждём, пока отработает рассылка, запущенная в фоне после сохранения поста. */
async function settle(postId: string) {
  for (let i = 0; i < 50; i++) {
    const p = await db.post.findUnique({ where: { id: postId } });
    if (p?.notifiedAt) {
      await new Promise((r) => setTimeout(r, 50));
      return;
    }
    await new Promise((r) => setTimeout(r, 20));
  }
}

async function setup() {
  const author = await register('author@example.com', 'Анна');
  const creator = await call('post', '/creators', author, {
    handle: 'anna',
    displayName: 'Анна',
  });
  const tier = await call('post', '/creators/me/tiers', author, {
    title: 'Basic',
    priceMonthlyTiyin: 2_000_000,
    level: 1,
  });
  const fan = await register('fan@example.com', 'Фанат');
  await subscribe(fan, tier.body.id);
  const stranger = await register('stranger@example.com', 'Прохожий');
  for (const [t, token] of [
    [fan, 'ExponentPushToken[fan-phone]'],
    [stranger, 'ExponentPushToken[stranger]'],
    [author, 'ExponentPushToken[author]'],
  ] as const) {
    const res = await call('post', '/me/push-devices', t, {
      token,
      platform: 'ios',
    });
    expect(res.status).toBe(200);
  }
  return { author, fan, stranger, creatorId: creator.body.id as string };
}

describe('пуш о новом посте', () => {
  it('подписчик получает пуш сразу после публикации, автор и прохожие нет', async () => {
    const { author } = await setup();
    const post = await call('post', '/posts', author, {
      title: 'Новое видео',
      body: 'секрет',
      visibility: 'subscribers',
    });
    await settle(post.body.id);
    expect(push.sent).toEqual([
      expect.objectContaining({
        to: 'ExponentPushToken[fan-phone]',
        title: 'Анна',
        body: 'Новый пост: Новое видео',
        data: { type: 'new_post', postId: post.body.id },
      }),
    ]);
    // Содержимое закрытого поста в пуш не попадает.
    expect(JSON.stringify(push.sent)).not.toContain('секрет');

    // Правка поста не рассылает его второй раз.
    await call('patch', `/posts/${post.body.id}`, author, { title: 'Правка' });
    expect(await notifications.sendDue()).toEqual([]);
    expect(push.sent).toHaveLength(1);
  });

  it('черновик рассылается, когда его публикуют; отложенный пост, когда наступает время', async () => {
    const { author } = await setup();
    const draft = await call('post', '/posts', author, {
      title: 'Черновик',
      body: '...',
      draft: true,
    });
    expect(await notifications.sendDue()).toEqual([]);
    await call('patch', `/posts/${draft.body.id}`, author, { draft: false });
    await settle(draft.body.id);
    expect(push.sent.map((m) => m.body)).toEqual(['Новый пост: Черновик']);

    const at = new Date(Date.now() + 60 * 60 * 1000);
    const later = await call('post', '/posts', author, {
      title: 'Через час',
      body: '...',
      publishedAt: at.toISOString(),
    });
    expect(later.status).toBe(201);
    expect(await notifications.sendDue()).toEqual([]);
    const res = await notifications.sendDue(new Date(at.getTime() + 1000));
    expect(res).toEqual([{ postId: later.body.id, status: 'sent', push: 1 }]);
    expect(push.sent).toHaveLength(2);
  });

  it('колокольчик у автора и общий выключатель отключают пуши', async () => {
    const { author, fan, creatorId } = await setup();
    let settings = await call('get', '/me/notifications', fan);
    expect(settings.body).toEqual({
      push: { enabled: true, devices: 1 },
      creators: [
        expect.objectContaining({ creatorId, handle: 'anna', enabled: true }),
      ],
    });

    await call('put', `/me/notifications/creators/${creatorId}`, fan, {
      enabled: false,
    });
    const p1 = await call('post', '/posts', author, { title: 'A', body: '.' });
    await settle(p1.body.id);
    expect(push.sent).toEqual([]);

    await call('put', `/me/notifications/creators/${creatorId}`, fan, {
      enabled: true,
    });
    settings = await call('patch', '/me/notifications', fan, { push: false });
    expect(settings.body.push.enabled).toBe(false);
    const p2 = await call('post', '/posts', author, { title: 'B', body: '.' });
    await settle(p2.body.id);
    expect(push.sent).toEqual([]);

    expect(
      (
        await call('put', `/me/notifications/creators/${creatorId}`, author, {
          enabled: false,
        })
      ).status,
    ).toBe(404);
  });

  it('недействующий токен удаляется, выход из аккаунта снимает устройство', async () => {
    const { author, fan } = await setup();
    push.dead.add('ExponentPushToken[fan-phone]');
    const p = await call('post', '/posts', author, { title: 'A', body: '.' });
    await settle(p.body.id);
    expect(
      await db.pushDevice.count({
        where: { token: 'ExponentPushToken[fan-phone]' },
      }),
    ).toBe(0);

    await call('post', '/me/push-devices', fan, {
      token: 'ExponentPushToken[fan-2]',
      platform: 'android',
    });
    const res = await call('delete', '/me/push-devices', fan, {
      token: 'ExponentPushToken[fan-2]',
    });
    expect(res.status).toBe(200);
    expect(
      (await call('get', '/me/notifications', fan)).body.push.devices,
    ).toBe(0);

    const bad = await call('post', '/me/push-devices', fan, {
      token: 'not-a-token',
      platform: 'ios',
    });
    expect(bad.status).toBe(400);
  });

  it('старый пост, опубликованный задним числом, не рассылается', async () => {
    const { author } = await setup();
    const p = await call('post', '/posts', author, {
      title: 'Архив',
      body: '.',
      publishedAt: new Date('2025-01-01').toISOString(),
    });
    await settle(p.body.id);
    expect(push.sent).toEqual([]);
  });

  it('ответ на комментарий приходит пушем тому, кому ответили', async () => {
    const { author } = await setup();
    const post = await call('post', '/posts', author, {
      title: 'Пост',
      body: '.',
      visibility: 'public',
    });
    await settle(post.body.id);
    push.sent = [];
    const fan = (
      await call('post', '/auth/login', undefined, {
        email: 'fan@example.com',
        password: 'password123',
      })
    ).body.token as string;
    const top = await call('post', `/posts/${post.body.id}/comments`, fan, {
      body: 'Привет',
    });
    // Свой ответ себе не уведомляет.
    await call('post', `/posts/${post.body.id}/comments`, fan, {
      body: 'дополню',
      parentId: top.body.id,
    });
    await call('post', `/posts/${post.body.id}/comments`, author, {
      body: 'Привет-привет',
      parentId: top.body.id,
    });
    await new Promise((r) => setTimeout(r, 200));
    expect(push.sent).toEqual([
      expect.objectContaining({
        to: 'ExponentPushToken[fan-phone]',
        title: 'Анна ответил(а) на ваш комментарий',
        body: 'Привет-привет',
        data: {
          type: 'comment_reply',
          postId: post.body.id,
          commentId: top.body.id,
        },
      }),
    ]);
  });
});
