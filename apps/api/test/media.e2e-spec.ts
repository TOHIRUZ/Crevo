import { createHmac, createVerify, generateKeyPairSync } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { mediaViewSchema, postViewSchema } from '@crevo/shared';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';
import { MuxVideoProvider, VIDEO_PROVIDER } from '../src/media/video.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const WEBHOOK_SECRET = 'whsec_test';
const muxCalls: { method: string; url: string; body: unknown }[] = [];
const fakeFetch = (async (url: string, init: RequestInit) => {
  muxCalls.push({
    method: init.method ?? 'GET',
    url,
    body: init.body ? JSON.parse(init.body as string) : undefined,
  });
  if (url.endsWith('/video/v1/uploads')) {
    return Response.json(
      {
        data: {
          id: `up_${muxCalls.length}`,
          url: 'https://storage.mux.test/upload',
        },
      },
      { status: 201 },
    );
  }
  return new Response(null, { status: 204 });
}) as unknown as typeof fetch;

const mux = new MuxVideoProvider(
  {
    tokenId: 'id',
    tokenSecret: 'secret',
    webhookSecret: WEBHOOK_SECRET,
    signingKeyId: 'kid1',
    signingPrivateKey: Buffer.from(
      privateKey.export({ type: 'pkcs1', format: 'pem' }),
    ).toString('base64'),
    corsOrigin: '*',
  },
  fakeFetch,
);

async function makeApp(withMux: boolean) {
  let builder = Test.createTestingModule({ imports: [AppModule] });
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
  await app.close();
  await muxApp.close();
});
beforeEach(async () => {
  await truncate(
    db,
    'TRUNCATE "Media", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
  muxCalls.length = 0;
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

async function creator(email = 'author@example.com', handle = 'anna') {
  const reg = await call('post', '/auth/register', undefined, {
    email,
    password: 'password123',
    displayName: email,
  });
  const token: string = reg.body.token;
  expect(
    (await call('post', '/creators', token, { handle, displayName: handle }))
      .status,
  ).toBe(201);
  return token;
}

const pathOf = (url: string) => {
  const u = new URL(url);
  expect(u.origin).toBe('http://api.test');
  return u.pathname + u.search;
};

/** Полный цикл загрузки фото в локальное хранилище. */
async function uploadImage(token: string, bytes = Buffer.from('fake-jpeg')) {
  const ticket = await call('post', '/media/uploads', token, {
    kind: 'image',
    contentType: 'image/jpeg',
    sizeBytes: bytes.length,
    fileName: 'photo.jpg',
  });
  expect(ticket.status).toBe(201);
  expect(ticket.body.media.status).toBe('uploading');
  const put = await request(app.getHttpServer())
    .put(pathOf(ticket.body.upload.url))
    .set('Content-Type', 'image/jpeg')
    .send(bytes);
  expect(put.status).toBe(200);
  const done = await call(
    'post',
    `/media/${ticket.body.media.id}/complete`,
    token,
  );
  expect(done.status).toBe(200);
  return mediaViewSchema.parse(done.body);
}

describe('загрузка фото', () => {
  it('загрузка, подписанная ссылка и защита от подделки', async () => {
    const token = await creator();
    const media = await uploadImage(token, Buffer.from('hello image'));
    expect(media.status).toBe('ready');
    expect(media.url).toBeTruthy();

    const get = await request(app.getHttpServer()).get(pathOf(media.url!));
    expect(get.status).toBe(200);
    expect(get.headers['content-type']).toContain('image/jpeg');
    expect(get.body.toString()).toBe('hello image');

    const forged = pathOf(media.url!).replace(/sig=[^&]+/, 'sig=AAAA');
    expect((await request(app.getHttpServer()).get(forged)).status).toBe(403);
  });

  it('проверяет формат и размер, не даёт завершить без файла', async () => {
    const token = await creator();
    const bad = await call('post', '/media/uploads', token, {
      kind: 'image',
      contentType: 'application/pdf',
      sizeBytes: 10,
    });
    expect(bad.status).toBe(400);
    const big = await call('post', '/media/uploads', token, {
      kind: 'image',
      contentType: 'image/png',
      sizeBytes: 50 * 1024 * 1024,
    });
    expect(big.status).toBe(400);

    const ticket = await call('post', '/media/uploads', token, {
      kind: 'image',
      contentType: 'image/png',
      sizeBytes: 10,
    });
    const early = await call(
      'post',
      `/media/${ticket.body.media.id}/complete`,
      token,
    );
    expect(early.status).toBe(409);
  });

  it('подписчик без страницы автора не может загружать', async () => {
    const reg = await call('post', '/auth/register', undefined, {
      email: 'fan@example.com',
      password: 'password123',
      displayName: 'Fan',
    });
    const res = await call('post', '/media/uploads', reg.body.token, {
      kind: 'image',
      contentType: 'image/png',
      sizeBytes: 10,
    });
    expect(res.status).toBe(403);
  });
});

describe('посты с медиа', () => {
  it('прикрепление, закрытый пост, порядок и удаление лишних файлов', async () => {
    const token = await creator();
    const a = await uploadImage(token);
    const b = await uploadImage(token);
    const c = await uploadImage(token);

    const created = await call('post', '/posts', token, {
      title: 'Фото дня',
      teaser: 'Смотрите',
      body: 'Текст',
      mediaIds: [b.id, a.id],
    });
    expect(created.status).toBe(201);
    const view = postViewSchema.parse(created.body);
    expect(view.media.map((m) => m.id)).toEqual([b.id, a.id]);
    expect(view.media[0].url).toBeTruthy();

    // Гость видит закрытый пост: без файлов и текста, но со счётчиком.
    const guest = postViewSchema.parse(
      (await call('get', `/posts/${view.id}`)).body,
    );
    expect(guest.locked).toBe(true);
    expect(guest.media).toEqual([]);
    expect(guest.body).toBeNull();
    expect(guest.mediaCount).toMatchObject({ image: 2, video: 0 });

    // Меняем состав: a убираем (удаляется), c добавляем первым.
    const upd = await call('patch', `/posts/${view.id}`, token, {
      mediaIds: [c.id, b.id],
    });
    expect(upd.status).toBe(200);
    expect(upd.body.media.map((m: { id: string }) => m.id)).toEqual([
      c.id,
      b.id,
    ]);
    expect(await db.media.findUnique({ where: { id: a.id } })).toBeNull();

    // Удаление поста удаляет и файлы.
    expect((await call('delete', `/posts/${view.id}`, token)).status).toBe(204);
    expect(await db.media.count()).toBe(0);
  });

  it('обложка видна всем у закрытого поста, заменяется и удаляется с постом', async () => {
    const token = await creator();
    const photo = await uploadImage(token);
    const cover = await uploadImage(token);
    const created = await call('post', '/posts', token, {
      title: 'Закрытое видео',
      body: 'Текст',
      mediaIds: [photo.id],
      coverMediaId: cover.id,
    });
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    expect(created.body.cover.id).toBe(cover.id);

    const guest = postViewSchema.parse(
      (await call('get', `/posts/${id}`)).body,
    );
    expect(guest.locked).toBe(true);
    expect(guest.media).toEqual([]);
    expect(guest.cover?.id).toBe(cover.id);
    expect(guest.cover?.url).toBeTruthy();
    // Обложка не считается вложением.
    expect(guest.mediaCount).toMatchObject({ image: 1, video: 0 });

    // Обложку нельзя сделать вложением, а вложение обложкой.
    expect(
      (await call('patch', `/posts/${id}`, token, { mediaIds: [cover.id] }))
        .status,
    ).toBe(400);
    expect(
      (await call('patch', `/posts/${id}`, token, { coverMediaId: photo.id }))
        .status,
    ).toBe(400);

    // Замена: старая обложка удаляется.
    const next = await uploadImage(token);
    const upd = await call('patch', `/posts/${id}`, token, {
      coverMediaId: next.id,
    });
    expect(upd.body.cover.id).toBe(next.id);
    expect(await db.media.findUnique({ where: { id: cover.id } })).toBeNull();

    // Чужую картинку обложкой не поставить.
    const other = await creator('other@example.com', 'other');
    const foreign = await uploadImage(other);
    expect(
      (await call('patch', `/posts/${id}`, token, { coverMediaId: foreign.id }))
        .status,
    ).toBe(400);

    // Пост удалён: обложка тоже.
    expect((await call('delete', `/posts/${id}`, token)).status).toBe(204);
    expect(await db.media.findUnique({ where: { id: next.id } })).toBeNull();
  });

  it('нельзя прикрепить чужой файл или файл из другого поста', async () => {
    const anna = await creator();
    const bob = await creator('bob@example.com', 'bob');
    const bobs = await uploadImage(bob);
    const res = await call('post', '/posts', anna, {
      title: 't',
      body: '',
      mediaIds: [bobs.id],
    });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_media');

    const mine = await uploadImage(anna);
    await call('post', '/posts', anna, {
      title: '1',
      body: '',
      mediaIds: [mine.id],
    });
    const again = await call('post', '/posts', anna, {
      title: '2',
      body: '',
      mediaIds: [mine.id],
    });
    expect(again.status).toBe(400);
  });

  it('открытый пост показывает файлы гостю, черновик скрыт', async () => {
    const token = await creator();
    const img = await uploadImage(token);
    const pub = await call('post', '/posts', token, {
      title: 'Всем',
      body: 'b',
      visibility: 'public',
      mediaIds: [img.id],
    });
    const guest = postViewSchema.parse(
      (await call('get', `/posts/${pub.body.id}`)).body,
    );
    expect(guest.media[0].url).toBeTruthy();

    const draft = await call('post', '/posts', token, {
      title: 'Черновик',
      body: 'b',
      visibility: 'public',
      draft: true,
    });
    expect((await call('get', `/posts/${draft.body.id}`)).status).toBe(404);
    expect((await call('get', `/posts/${draft.body.id}`, token)).status).toBe(
      200,
    );
    const list = await call('get', '/creators/anna/posts');
    expect(list.body.items.map((p: { id: string }) => p.id)).toEqual([
      pub.body.id,
    ]);
    const own = await call('get', '/creators/anna/posts', token);
    expect(own.body.items).toHaveLength(2);
  });

  it('PATCH одного поля не сбрасывает остальные', async () => {
    const token = await creator();
    const post = await call('post', '/posts', token, {
      title: 'Old',
      teaser: 'keep me',
      body: 'b',
      visibility: 'public',
    });
    const upd = await call('patch', `/posts/${post.body.id}`, token, {
      title: 'New',
    });
    expect(upd.body).toMatchObject({
      title: 'New',
      teaser: 'keep me',
      visibility: 'public',
    });
  });
});

describe('видео через Mux', () => {
  function signed(body: object, secret = WEBHOOK_SECRET) {
    const raw = JSON.stringify(body);
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');
    return { raw, header: `t=${t},v1=${v1}` };
  }
  const webhook = (body: object, secret?: string) => {
    const { raw, header } = signed(body, secret);
    return request(muxApp.getHttpServer())
      .post('/webhooks/mux')
      .set('Content-Type', 'application/json')
      .set('mux-signature', header)
      .send(raw);
  };

  it('Direct Upload, вебхук asset.ready и подписанная ссылка на поток', async () => {
    const token = await creator();
    const ticket = await call(
      'post',
      '/media/uploads',
      token,
      { kind: 'video', contentType: 'video/mp4', sizeBytes: 1000 },
      muxApp,
    );
    expect(ticket.status).toBe(201);
    expect(ticket.body.upload.url).toBe('https://storage.mux.test/upload');
    const mediaId: string = ticket.body.media.id;
    expect(muxCalls[0].body).toMatchObject({
      new_asset_settings: {
        playback_policies: ['signed'],
        passthrough: mediaId,
      },
    });

    const done = await call(
      'post',
      `/media/${mediaId}/complete`,
      token,
      undefined,
      muxApp,
    );
    expect(done.body.status).toBe('processing');
    expect(done.body.streamUrl).toBeNull();

    // Поддельная подпись отклоняется.
    const forged = await webhook(
      { type: 'video.asset.ready', data: { id: 'x' } },
      'wrong',
    );
    expect(forged.status).toBe(403);

    const ok = await webhook({
      type: 'video.asset.ready',
      data: {
        id: 'asset_1',
        passthrough: mediaId,
        duration: 12.5,
        playback_ids: [{ id: 'pb_signed', policy: 'signed' }],
        tracks: [{ type: 'video', max_width: 1920, max_height: 1080 }],
      },
    });
    expect(ok.status).toBe(200);

    const ready = mediaViewSchema.parse(
      (await call('get', `/media/${mediaId}`, token, undefined, muxApp)).body,
    );
    expect(ready).toMatchObject({
      status: 'ready',
      durationSec: 12.5,
      width: 1920,
    });
    const token1 = new URL(ready.streamUrl!).searchParams.get('token')!;
    expect(ready.streamUrl).toContain('https://stream.mux.com/pb_signed.m3u8');
    const [h, p, sig] = token1.split('.');
    expect(JSON.parse(Buffer.from(p, 'base64url').toString())).toMatchObject({
      sub: 'pb_signed',
      aud: 'v',
    });
    expect(JSON.parse(Buffer.from(h, 'base64url').toString()).kid).toBe('kid1');
    expect(
      createVerify('RSA-SHA256')
        .update(`${h}.${p}`)
        .verify(publicKey, sig, 'base64url'),
    ).toBe(true);

    // Удаление файла удаляет ассет в Mux.
    await call('delete', `/media/${mediaId}`, token, undefined, muxApp);
    expect(muxCalls.at(-1)).toMatchObject({
      method: 'DELETE',
      url: 'https://api.mux.com/video/v1/assets/asset_1',
    });
  });

  it('ошибка обработки в Mux помечает файл', async () => {
    const token = await creator();
    const ticket = await call(
      'post',
      '/media/uploads',
      token,
      { kind: 'video', contentType: 'video/mp4', sizeBytes: 1000 },
      muxApp,
    );
    await webhook({
      type: 'video.asset.errored',
      data: {
        id: 'asset_2',
        passthrough: ticket.body.media.id,
        errors: { messages: ['bad file'] },
      },
    });
    const m = await db.media.findUniqueOrThrow({
      where: { id: ticket.body.media.id },
    });
    expect(m).toMatchObject({ status: 'errored', errorMessage: 'bad file' });
  });

  it('без ключей Mux вебхука нет, видео грузится файлом', async () => {
    expect(
      (await request(app.getHttpServer()).post('/webhooks/mux').send({}))
        .status,
    ).toBe(404);
    const token = await creator();
    const ticket = await call('post', '/media/uploads', token, {
      kind: 'video',
      contentType: 'video/mp4',
      sizeBytes: 5,
    });
    await request(app.getHttpServer())
      .put(pathOf(ticket.body.upload.url))
      .set('Content-Type', 'video/mp4')
      .send(Buffer.from('video'));
    const done = await call(
      'post',
      `/media/${ticket.body.media.id}/complete`,
      token,
    );
    expect(done.body).toMatchObject({ status: 'ready', streamUrl: null });
    expect(done.body.url).toContain('.mp4');
  });
});

describe('скачивание видео в приложение', () => {
  function signedHook(body: object) {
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

  async function viewer(email: string) {
    const reg = await call('post', '/auth/register', undefined, {
      email,
      password: 'password123',
      displayName: email,
    });
    return reg.body.token as string;
  }

  it('файл без Mux: открытый пост качается, закрытый нет, проверка срока', async () => {
    const token = await creator();
    const ticket = await call('post', '/media/uploads', token, {
      kind: 'video',
      contentType: 'video/mp4',
      sizeBytes: 5,
    });
    await request(app.getHttpServer())
      .put(pathOf(ticket.body.upload.url))
      .set('Content-Type', 'video/mp4')
      .send(Buffer.from('video'));
    await call('post', `/media/${ticket.body.media.id}/complete`, token);
    const open = await call('post', '/posts', token, {
      title: 'Открытое видео',
      body: '.',
      visibility: 'public',
      mediaIds: [ticket.body.media.id],
    });
    const locked = await call('post', '/posts', token, {
      title: 'Закрытый текст',
      body: '.',
    });
    const fan = await viewer('fan@example.com');

    const dl = await call('post', `/posts/${open.body.id}/download`, fan);
    expect(dl.status).toBe(200);
    expect(dl.body.items).toHaveLength(1);
    const file = await request(app.getHttpServer()).get(
      pathOf(dl.body.items[0].url),
    );
    expect(file.body.toString()).toBe('video');
    const days =
      (new Date(dl.body.offlineUntil).getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(30);

    expect(
      (await call('post', `/posts/${locked.body.id}/download`, fan)).body.error,
    ).toBe('post_locked');
    expect((await call('post', `/posts/${open.body.id}/download`)).status).toBe(
      401,
    );

    const check = await call('post', '/me/downloads/check', fan, {
      postIds: [open.body.id, locked.body.id, 'gone'],
    });
    expect(check.body.items).toEqual([
      { postId: open.body.id, allowed: true, offlineUntil: expect.any(String) },
      { postId: locked.body.id, allowed: false, offlineUntil: null },
      { postId: 'gone', allowed: false, offlineUntil: null },
    ]);
  });

  it('Mux: MP4-копия заказывается при загрузке, ссылка подписана; пока копии нет, 409', async () => {
    const token = await creator();
    const ticket = await call(
      'post',
      '/media/uploads',
      token,
      { kind: 'video', contentType: 'video/mp4', sizeBytes: 1000 },
      muxApp,
    );
    expect(muxCalls[0].body).toMatchObject({
      new_asset_settings: {
        static_renditions: [{ resolution: '720p' }, { resolution: '480p' }],
      },
    });
    const mediaId: string = ticket.body.media.id;
    await signedHook({
      type: 'video.asset.ready',
      data: {
        id: 'asset_9',
        passthrough: mediaId,
        playback_ids: [{ id: 'pb9', policy: 'signed' }],
      },
    });
    const post = await call(
      'post',
      '/posts',
      token,
      { title: 'Видео', body: '.', visibility: 'public', mediaIds: [mediaId] },
      muxApp,
    );
    const fan = await viewer('fan@example.com');
    const early = await call(
      'post',
      `/posts/${post.body.id}/download`,
      fan,
      undefined,
      muxApp,
    );
    expect(early.status).toBe(409);
    expect(early.body.error).toBe('download_preparing');
    // Для видео без копии заказываем её.
    expect(muxCalls.at(-1)?.url).toBe(
      'https://api.mux.com/video/v1/assets/asset_9/static-renditions',
    );

    await signedHook({
      type: 'video.asset.static_rendition.ready',
      data: {
        id: 'r1',
        asset_id: 'asset_9',
        resolution: '480p',
        status: 'ready',
      },
    });
    await signedHook({
      type: 'video.asset.static_rendition.ready',
      data: {
        id: 'r2',
        asset_id: 'asset_9',
        resolution: '720p',
        status: 'ready',
      },
    });
    // 480p после 720p не понижает качество.
    await signedHook({
      type: 'video.asset.static_rendition.ready',
      data: {
        id: 'r1',
        asset_id: 'asset_9',
        resolution: '480p',
        status: 'ready',
      },
    });
    const dl = await call(
      'post',
      `/posts/${post.body.id}/download`,
      fan,
      undefined,
      muxApp,
    );
    expect(dl.status).toBe(200);
    expect(dl.body.items[0].url).toMatch(
      /^https:\/\/stream\.mux\.com\/pb9\/720p\.mp4\?token=/,
    );
  });
});
