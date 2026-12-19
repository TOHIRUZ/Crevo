import { createHmac, generateKeyPairSync } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { liveViewSchema } from '@crevo/shared';
import { AppModule } from '../src/app.module.js';
import { TEST_STREAM_URL } from '../src/live/live.service.js';
import { MuxVideoProvider, VIDEO_PROVIDER } from '../src/media/video.js';
import {
  PUSH_SENDER,
  type PushMessage,
  type PushSender,
  type PushTicket,
} from '../src/notifications/push.sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';

class FakePush implements PushSender {
  sent: PushMessage[] = [];
  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    this.sent.push(...messages);
    return messages.map(() => ({ status: 'ok', id: 't' }));
  }
}

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const WEBHOOK_SECRET = 'whsec_live';
const muxCalls: { method: string; url: string }[] = [];
const fakeFetch = (async (url: string, init: RequestInit) => {
  muxCalls.push({ method: init.method ?? 'GET', url });
  if (url.endsWith('/video/v1/live-streams')) {
    return Response.json(
      {
        data: {
          id: 'ls_1',
          stream_key: 'sk_secret',
          playback_ids: [{ id: 'pb_live', policy: 'signed' }],
        },
      },
      { status: 201 },
    );
  }
  if (url.endsWith('/reset-stream-key')) {
    return Response.json({ data: { stream_key: 'sk_new' } });
  }
  return new Response(null, { status: 204 });
}) as unknown as typeof fetch;

const mux = new MuxVideoProvider(
  {
    tokenId: 'id',
    tokenSecret: 'secret',
    webhookSecret: WEBHOOK_SECRET,
    signingKeyId: 'kid1',
    signingPrivateKey: privateKey
      .export({ type: 'pkcs1', format: 'pem' })
      .toString(),
    corsOrigin: '*',
  },
  fakeFetch,
);

const push = new FakePush();

async function makeApp(withMux: boolean) {
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PUSH_SENDER)
    .useValue(push);
  if (withMux) builder = builder.overrideProvider(VIDEO_PROVIDER).useValue(mux);
  const app = (await builder.compile()).createNestApplication<
    INestApplication<App>
  >({ rawBody: true });
  await app.init();
  return app;
}

let app: INestApplication<App>;
let muxApp: INestApplication<App>;
let db: PrismaService;

beforeAll(async () => {
  app = await makeApp(false);
  muxApp = await makeApp(true);
  db = app.get(PrismaService);
});
afterAll(async () => {
  // Пуши об эфире уходят в фоне: даём им закончиться до закрытия базы.
  await new Promise((r) => setTimeout(r, 200));
  await app.close();
  await muxApp.close();
});
beforeEach(async () => {
  await truncate(
    db,
    'TRUNCATE "LiveChatMessage", "LiveViewer", "LiveStream", "PushDevice", "Media", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
  muxCalls.length = 0;
  push.sent.length = 0;
});

type Method = 'get' | 'post' | 'patch' | 'delete';
async function call(
  method: Method,
  url: string,
  token?: string,
  body?: object,
  target = app,
) {
  let req = request(target.getHttpServer())[method](url);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  const res = body ? await req.send(body) : await req;
  return { status: res.status, body: res.body };
}

async function user(email: string) {
  const reg = await call('post', '/auth/register', undefined, {
    email,
    password: 'password123',
    displayName: email.split('@')[0],
  });
  expect(reg.status).toBe(201);
  return { token: reg.body.token as string, id: reg.body.user.id as string };
}

/** Автор с двумя тарифами (уровни 1 и 2). */
async function creator() {
  const u = await user('author@example.com');
  const res = await call('post', '/creators', u.token, {
    handle: 'anna',
    displayName: 'Анна',
  });
  expect(res.status).toBe(201);
  const profile = await db.creatorProfile.findUniqueOrThrow({
    where: { userId: u.id },
  });
  const [basic, vip] = await Promise.all(
    [1, 2].map((level) =>
      db.tier.create({
        data: {
          creatorId: profile.id,
          title: `Уровень ${level}`,
          priceMonthlyTiyin: level * 1_000_000,
          level,
        },
      }),
    ),
  );
  return { ...u, profileId: profile.id, basic, vip };
}

async function subscribe(userId: string, creatorId: string, tierId: string) {
  const now = Date.now();
  await db.subscription.create({
    data: {
      subscriberId: userId,
      creatorId,
      tierId,
      currentPeriodStart: new Date(now - 1000),
      currentPeriodEnd: new Date(now + 30 * 86_400_000),
    },
  });
}

async function settlePush(count: number) {
  for (let i = 0; i < 50 && push.sent.length < count; i++) {
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('Прямые эфиры, тестовый режим (без Mux)', () => {
  it('смотрят только подписчики, чат, счётчик зрителей, конец эфира', async () => {
    const author = await creator();
    const fan = await user('fan@example.com');
    const stranger = await user('stranger@example.com');
    await subscribe(fan.id, author.profileId, author.basic.id);
    await db.pushDevice.create({
      data: {
        userId: fan.id,
        token: 'ExponentPushToken[fan]',
        platform: 'ios',
      },
    });

    const created = await call('post', '/creators/me/live', author.token, {
      title: 'Вечерний эфир',
      description: 'Отвечаю на вопросы',
    });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('scheduled');
    expect(created.body.visibility).toBe('subscribers');
    expect(created.body.testMode).toBe(true);
    expect(created.body.ingest.streamKey).toMatch(/^test-/);
    const id: string = created.body.id;

    // Подписчик не автор: ключа нет, студия чужого эфира недоступна.
    expect(
      (await call('get', `/creators/me/live/${id}`, fan.token)).status,
    ).toBe(403);

    // До начала: подписчику доступ открыт, но потока ещё нет.
    const before = await call('get', `/live/${id}`, fan.token);
    expect(liveViewSchema.parse(before.body).locked).toBe(false);
    expect(before.body.playback).toBeNull();
    expect(before.body).not.toHaveProperty('ingest');

    const started = await call(
      'post',
      `/creators/me/live/${id}/start`,
      author.token,
    );
    expect(started.body.status).toBe('live');
    await settlePush(1);
    expect(push.sent).toEqual([
      expect.objectContaining({
        to: 'ExponentPushToken[fan]',
        title: 'Анна в прямом эфире',
        body: 'Вечерний эфир',
        data: { type: 'live', liveId: id },
      }),
    ]);

    const asFan = await call('get', `/live/${id}`, fan.token);
    expect(asFan.body.playback.streamUrl).toBe(TEST_STREAM_URL);

    for (const [token, reason] of [
      [undefined, 'login_required'],
      [stranger.token, 'subscription_required'],
    ] as const) {
      const v = await call('get', `/live/${id}`, token);
      expect(v.body).toMatchObject({ locked: true, accessReason: reason });
      expect(v.body.playback).toBeNull();
      expect((await call('get', `/live/${id}/chat`, token)).status).toBe(403);
    }
    expect(
      (await call('post', `/live/${id}/chat`, stranger.token, { body: 'hi' }))
        .status,
    ).toBe(403);

    // Список: эфир идёт, ссылки на поток в списке нет.
    const list = await call('get', '/live', stranger.token);
    expect(list.body.live.map((l: { id: string }) => l.id)).toEqual([id]);
    expect(list.body.live[0].playback).toBeNull();

    // Чат и счётчик.
    expect(
      (await call('post', `/live/${id}/heartbeat`, fan.token)).body.viewers,
    ).toBe(1);
    const m1 = await call('post', `/live/${id}/chat`, fan.token, {
      body: 'Привет!',
    });
    expect(m1.status).toBe(201);
    expect(
      (await call('post', `/live/${id}/chat`, fan.token, { body: 'ещё' })).body
        .error,
    ).toBe('chat_too_fast');
    const m2 = await call('post', `/live/${id}/chat`, author.token, {
      body: 'Привет всем',
    });
    expect(m2.body.isAuthor).toBe(true);

    const chat = await call('get', `/live/${id}/chat`, fan.token);
    expect(chat.body).toMatchObject({ viewers: 1, status: 'live' });
    expect(chat.body.messages.map((m: { body: string }) => m.body)).toEqual([
      'Привет!',
      'Привет всем',
    ]);
    const after = await call(
      'get',
      `/live/${id}/chat?after=${m1.body.id}`,
      fan.token,
    );
    expect(after.body.messages).toHaveLength(1);

    // Автор эфира удаляет сообщение зрителя; чужое сообщение зритель удалить не может.
    expect(
      (await call('delete', `/live/${id}/chat/${m2.body.id}`, fan.token))
        .status,
    ).toBe(403);
    expect(
      (await call('delete', `/live/${id}/chat/${m1.body.id}`, author.token))
        .status,
    ).toBe(204);
    const afterDelete = await call(
      'get',
      `/live/${id}/chat?after=${m2.body.id}`,
      fan.token,
    );
    expect(afterDelete.body.deletedIds).toEqual([m1.body.id]);

    // Удалить идущий эфир нельзя, завершить можно.
    expect(
      (await call('delete', `/creators/me/live/${id}`, author.token)).status,
    ).toBe(409);
    const ended = await call(
      'post',
      `/creators/me/live/${id}/end`,
      author.token,
    );
    expect(ended.body).toMatchObject({ status: 'ended', ingest: null });
    expect((await call('get', `/live/${id}`, fan.token)).body.playback).toBe(
      null,
    );
    expect(
      (await call('post', `/live/${id}/chat`, fan.token, { body: 'пока' }))
        .status,
    ).toBe(409);
    expect((await call('get', '/live')).body.live).toEqual([]);
  });

  it('эфир с тарифа: подписка уровнем ниже не открывает', async () => {
    const author = await creator();
    const low = await user('low@example.com');
    const high = await user('high@example.com');
    await subscribe(low.id, author.profileId, author.basic.id);
    await subscribe(high.id, author.profileId, author.vip.id);

    const bad = await call('post', '/creators/me/live', author.token, {
      title: 'VIP',
      visibility: 'tier',
    });
    expect(bad.status).toBe(400);

    const created = await call('post', '/creators/me/live', author.token, {
      title: 'VIP',
      visibility: 'tier',
      minTierId: author.vip.id,
      scheduledAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect(created.status).toBe(201);
    const id: string = created.body.id;

    // Анонс виден подписчикам автора и на странице автора.
    const upcoming = await call('get', '/live', low.token);
    expect(upcoming.body.upcoming.map((l: { id: string }) => l.id)).toEqual([
      id,
    ]);
    expect(
      (await call('get', '/live?creator=anna')).body.upcoming,
    ).toHaveLength(1);
    expect((await call('get', '/live')).body.upcoming).toEqual([]);

    await call('post', `/creators/me/live/${id}/start`, author.token);
    expect((await call('get', `/live/${id}`, low.token)).body).toMatchObject({
      locked: true,
      accessReason: 'higher_tier_required',
      playback: null,
    });
    expect(
      (await call('get', `/live/${id}`, high.token)).body.playback.streamUrl,
    ).toBe(TEST_STREAM_URL);

    // Автор открывает эфир всем подписчикам прямо во время эфира.
    const patched = await call(
      'patch',
      `/creators/me/live/${id}`,
      author.token,
      { visibility: 'subscribers' },
    );
    expect(patched.body).toMatchObject({
      visibility: 'subscribers',
      minTier: null,
    });
    expect((await call('get', `/live/${id}`, low.token)).body.locked).toBe(
      false,
    );
  });
});

describe('Прямые эфиры с Mux', () => {
  function webhook(body: object) {
    const raw = JSON.stringify(body);
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac('sha256', WEBHOOK_SECRET)
      .update(`${t}.${raw}`)
      .digest('hex');
    return request(muxApp.getHttpServer())
      .post('/webhooks/mux')
      .set('Content-Type', 'application/json')
      .set('mux-signature', `t=${t},v1=${v1}`)
      .send(raw);
  }

  it('ключ OBS, вебхуки active/idle, запись становится постом', async () => {
    const author = await creator();
    const fan = await user('fan@example.com');
    await subscribe(fan.id, author.profileId, author.basic.id);

    const created = await call(
      'post',
      '/creators/me/live',
      author.token,
      { title: 'Стрим', description: 'Готовим плов' },
      muxApp,
    );
    expect(created.status).toBe(201);
    expect(created.body.ingest).toEqual({
      serverUrl: 'rtmps://global-live.mux.com:443/app',
      rtmpUrl: 'rtmp://global-live.mux.com:5222/app',
      streamKey: 'sk_secret',
      testMode: false,
    });
    const id: string = created.body.id;
    // Кнопка «начать» только для тестового режима: с Mux эфир начинает сигнал из OBS.
    expect(
      (
        await call(
          'post',
          `/creators/me/live/${id}/start`,
          author.token,
          undefined,
          muxApp,
        )
      ).status,
    ).toBe(409);

    const reset = await call(
      'post',
      `/creators/me/live/${id}/reset-key`,
      author.token,
      undefined,
      muxApp,
    );
    expect(reset.body.ingest.streamKey).toBe('sk_new');

    expect(
      (
        await webhook({
          type: 'video.live_stream.active',
          data: { id: 'ls_1', passthrough: id },
        })
      ).status,
    ).toBe(200);
    const live = await call('get', `/live/${id}`, fan.token, undefined, muxApp);
    expect(live.body.status).toBe('live');
    expect(live.body.playback.streamUrl).toMatch(
      /^https:\/\/stream\.mux\.com\/pb_live\.m3u8\?token=/,
    );

    // Ассет записи готов во время эфира: его не удаляем как «ничей».
    await webhook({
      type: 'video.asset.ready',
      data: {
        id: 'asset_rec',
        live_stream_id: 'ls_1',
        passthrough: id,
        playback_ids: [{ id: 'pb_rec', policy: 'signed' }],
      },
    });
    expect(muxCalls.some((c) => c.method === 'DELETE')).toBe(false);

    await webhook({
      type: 'video.live_stream.idle',
      data: { id: 'ls_1', passthrough: id },
    });
    expect(muxCalls.at(-1)).toEqual({
      method: 'PUT',
      url: 'https://api.mux.com/video/v1/live-streams/ls_1/disable',
    });
    await webhook({
      type: 'video.asset.live_stream_completed',
      data: {
        id: 'asset_rec',
        live_stream_id: 'ls_1',
        passthrough: id,
        duration: 1834.2,
        playback_ids: [{ id: 'pb_rec', policy: 'signed' }],
        tracks: [{ type: 'video', max_width: 1280, max_height: 720 }],
      },
    });
    const ended = await call(
      'get',
      `/live/${id}`,
      fan.token,
      undefined,
      muxApp,
    );
    expect(ended.body.status).toBe('ended');
    expect(ended.body.recordingPostId).toBeTruthy();

    const post = await call(
      'get',
      `/posts/${ended.body.recordingPostId}`,
      fan.token,
      undefined,
      muxApp,
    );
    expect(post.body).toMatchObject({
      title: 'Стрим',
      body: 'Готовим плов',
      visibility: 'subscribers',
      locked: false,
      videoDurationSec: 1834.2,
    });
    expect(post.body.media[0].streamUrl).toMatch(/pb_rec\.m3u8/);
  });

  it('запись не нужна: ассет удаляется', async () => {
    const author = await creator();
    const created = await call(
      'post',
      '/creators/me/live',
      author.token,
      { title: 'Без записи', saveRecording: false },
      muxApp,
    );
    await webhook({ type: 'video.live_stream.active', data: { id: 'ls_1' } });
    await webhook({
      type: 'video.asset.live_stream_completed',
      data: {
        id: 'asset_x',
        live_stream_id: 'ls_1',
        playback_ids: [{ id: 'pb', policy: 'signed' }],
      },
    });
    expect(muxCalls).toContainEqual({
      method: 'DELETE',
      url: 'https://api.mux.com/video/v1/assets/asset_x',
    });
    const live = await db.liveStream.findUniqueOrThrow({
      where: { id: created.body.id },
    });
    expect(live.recordingPostId).toBeNull();
  });
});
