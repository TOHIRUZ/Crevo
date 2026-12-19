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
    'TRUNCATE "WatchProgress", "WatchLater", "Comment", "PostReaction", "LedgerEntry", "Payout", "PayoutCard", "Payment", "PaymentMethod", "Media", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
});

async function call(
  method: 'get' | 'post' | 'put' | 'delete',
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

/** Автор с тарифом, закрытым постом для подписчиков и открытым постом. */
async function setup() {
  const author = await register('author@example.com', 'Анна');
  await call('post', '/creators', author, {
    handle: 'anna',
    displayName: 'Анна',
  });
  const tier = await call('post', '/creators/me/tiers', author, {
    title: 'Basic',
    priceMonthlyTiyin: 2_000_000,
    level: 1,
  });
  const locked = await call('post', '/posts', author, {
    title: 'Закрытый',
    body: 'секрет',
    visibility: 'subscribers',
  });
  const open = await call('post', '/posts', author, {
    title: 'Открытый',
    body: 'для всех',
    visibility: 'public',
  });
  const fan = await register('fan@example.com', 'Фанат');
  const card = await call('post', '/me/payment-methods', fan, {
    provider: 'payme',
    number: '8600 1234 5678 0001',
    expire: '03/29',
  });
  await call('post', `/me/payment-methods/${card.body.id}/verify`, fan, {
    code: '666666',
  });
  const sub = await call('post', `/tiers/${tier.body.id}/subscribe`, fan, {
    paymentMethodId: card.body.id,
  });
  expect(sub.body.subscription.status).toBe('active');
  const stranger = await register('stranger@example.com', 'Прохожий');
  return {
    author,
    fan,
    stranger,
    lockedId: locked.body.id as string,
    openId: open.body.id as string,
  };
}

type Item = { id: string; locked: boolean; stats: Record<string, unknown> };
const ids = (body: { items: Item[] }) => body.items.map((p) => p.id);

describe('история и «Продолжить просмотр»', () => {
  it('сохраняет позицию, считает просмотры и убирает досмотренное', async () => {
    const { fan, stranger, lockedId, openId } = await setup();

    let res = await call('put', `/posts/${lockedId}/progress`, fan, {
      positionSec: 42,
      durationSec: 600,
    });
    expect(res).toEqual({
      status: 200,
      body: { positionSec: 42, durationSec: 600, completed: false },
    });
    // Открыл текстовый пост: в истории есть, в «Продолжить» нет.
    await call('put', `/posts/${openId}/progress`, fan, { positionSec: 0 });
    await call('put', `/posts/${openId}/progress`, stranger, {
      positionSec: 0,
    });

    res = await call('get', '/me/continue', fan);
    expect(ids(res.body)).toEqual([lockedId]);
    expect(res.body.items[0].stats).toMatchObject({
      views: 1,
      myProgress: { positionSec: 42, durationSec: 600, completed: false },
    });

    res = await call('get', '/me/history', fan);
    expect(ids(res.body)).toEqual([openId, lockedId]);
    expect(res.body.items[0].watchedAt).toEqual(expect.any(String));

    res = await call('get', `/posts/${openId}`);
    expect(res.body.stats).toMatchObject({ views: 2, myProgress: null });

    // Позиция без длины берёт длину из прошлой записи; 590 из 600 = досмотрел.
    res = await call('put', `/posts/${lockedId}/progress`, fan, {
      positionSec: 590,
    });
    expect(res.body).toEqual({
      positionSec: 590,
      durationSec: 600,
      completed: true,
    });
    res = await call('get', '/me/continue', fan);
    expect(ids(res.body)).toEqual([]);

    await call('delete', `/me/history/${openId}`, fan);
    res = await call('get', '/me/history', fan);
    expect(ids(res.body)).toEqual([lockedId]);
    await call('delete', '/me/history', fan);
    res = await call('get', '/me/history', fan);
    expect(ids(res.body)).toEqual([]);
  });

  it('закрытый пост нельзя записать в историю, гостю списки недоступны', async () => {
    const { stranger, lockedId } = await setup();
    let res = await call('put', `/posts/${lockedId}/progress`, stranger, {
      positionSec: 10,
    });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('post_locked');
    res = await call('get', '/me/history');
    expect(res.status).toBe(401);
    res = await call('put', `/posts/${lockedId}/progress`, stranger, {
      positionSec: -1,
    });
    expect(res.status).toBe(400);
  });
});

describe('«Смотреть позже»', () => {
  it('добавляет и убирает, закрытый пост остаётся закрытым', async () => {
    const { stranger, lockedId, openId } = await setup();
    let res = await call('put', `/me/watch-later/${lockedId}`, stranger);
    expect(res).toEqual({ status: 200, body: { inWatchLater: true } });
    await call('put', `/me/watch-later/${openId}`, stranger);
    await call('put', `/me/watch-later/${openId}`, stranger);

    res = await call('get', '/me/watch-later', stranger);
    expect(ids(res.body)).toEqual([openId, lockedId]);
    const locked = res.body.items.find((p: Item) => p.id === lockedId);
    expect(locked).toMatchObject({ locked: true, body: null, media: [] });
    expect(locked.stats.inWatchLater).toBe(true);

    res = await call('delete', `/me/watch-later/${openId}`, stranger);
    expect(res.body).toEqual({ inWatchLater: false });
    res = await call('get', '/me/watch-later', stranger);
    expect(ids(res.body)).toEqual([lockedId]);

    res = await call('put', '/me/watch-later/nope', stranger);
    expect(res.status).toBe(404);
  });
});

describe('главная и «Следующее»', () => {
  it('показывает посты всех авторов с доступом по подписке, ищет и фильтрует', async () => {
    const { fan, author, lockedId, openId } = await setup();
    await call('post', '/posts', author, {
      title: 'Черновик',
      body: 'x',
      visibility: 'public',
      draft: true,
    });

    let res = await call('get', '/explore');
    expect(ids(res.body)).toEqual([openId, lockedId]);
    expect(res.body.items[1]).toMatchObject({
      locked: true,
      body: null,
      creator: { handle: 'anna' },
      videoDurationSec: null,
    });

    res = await call('get', '/explore', fan);
    expect(res.body.items.every((p: Item) => !p.locked)).toBe(true);

    res = await call('get', `/explore?q=${encodeURIComponent('закрыт')}`);
    expect(ids(res.body)).toEqual([lockedId]);
    res = await call('get', `/explore?q=${encodeURIComponent('анна')}`);
    expect(ids(res.body)).toHaveLength(2);
    res = await call('get', '/explore?kind=video');
    expect(ids(res.body)).toEqual([]);
    res = await call('get', '/explore?kind=text');
    expect(ids(res.body)).toHaveLength(2);

    res = await call('get', `/posts/${openId}/related`);
    expect(ids(res.body)).toEqual([lockedId]);
  });
});

describe('«Новое»', () => {
  it('свежие видео из подписок, пока зритель их не открыл', async () => {
    const { author, fan, stranger } = await setup();
    const up = await call('post', '/media/uploads', author, {
      kind: 'video',
      contentType: 'video/mp4',
      sizeBytes: 4,
      fileName: 'a.mp4',
    });
    await request(app.getHttpServer())
      .put(
        new URL(up.body.upload.url).pathname +
          new URL(up.body.upload.url).search,
      )
      .set(up.body.upload.headers)
      .send(Buffer.from('test'));
    await call('post', `/media/${up.body.media.id}/complete`, author);
    const video = await call('post', '/posts', author, {
      title: 'Видео',
      body: '',
      visibility: 'subscribers',
      mediaIds: [up.body.media.id],
    });
    expect(video.status).toBe(201);

    let res = await call('get', '/me/new', fan);
    expect(ids(res.body)).toEqual([video.body.id]);
    res = await call('get', '/me/new', stranger);
    expect(ids(res.body)).toEqual([]);

    await call('put', `/posts/${video.body.id}/progress`, fan, {
      positionSec: 0,
    });
    res = await call('get', '/me/new', fan);
    expect(ids(res.body)).toEqual([]);
  });
});
