import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { mediaViewSchema, postViewSchema } from '@crevo/shared';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';

let app: INestApplication<App>;
let db: PrismaService;

beforeAll(async () => {
  app = (
    await Test.createTestingModule({ imports: [AppModule] }).compile()
  ).createNestApplication<INestApplication<App>>();
  await app.init();
  db = app.get(PrismaService);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  await truncate(
    db,
    'TRUNCATE "Media", "Post", "PostEmbed", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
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

async function register(email: string) {
  const reg = await call('post', '/auth/register', undefined, {
    email,
    password: 'password123',
    displayName: email,
  });
  return reg.body.token as string;
}

async function creator() {
  const token = await register('author@example.com');
  expect(
    (
      await call('post', '/creators', token, {
        handle: 'anna',
        displayName: 'Anna',
      })
    ).status,
  ).toBe(201);
  return token;
}

const pathOf = (url: string) => {
  const u = new URL(url);
  return u.pathname + u.search;
};

async function upload(
  token: string,
  input: {
    kind: string;
    contentType: string;
    fileName: string;
    durationSec?: number;
  },
  bytes = Buffer.from('content'),
) {
  const ticket = await call('post', '/media/uploads', token, {
    ...input,
    sizeBytes: bytes.length,
  });
  expect(ticket.status).toBe(201);
  const put = await request(app.getHttpServer())
    .put(pathOf(ticket.body.upload.url))
    .set('Content-Type', input.contentType)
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

describe('аудио и файлы', () => {
  it('аудио: загрузка с длительностью и ссылка для плеера', async () => {
    const token = await creator();
    const audio = await upload(token, {
      kind: 'audio',
      contentType: 'audio/mpeg',
      fileName: 'Выпуск 1.mp3',
      durationSec: 1834.5,
    });
    expect(audio).toMatchObject({
      kind: 'audio',
      status: 'ready',
      durationSec: 1834.5,
    });
    const get = await request(app.getHttpServer()).get(pathOf(audio.url!));
    expect(get.status).toBe(200);
    expect(get.headers['content-type']).toContain('audio/mpeg');
    expect(get.headers['content-disposition']).toBeUndefined();
  });

  it('файл: любой безопасный тип, отдаётся на скачивание под своим именем', async () => {
    const token = await creator();
    const file = await upload(
      token,
      {
        kind: 'file',
        contentType: 'application/pdf',
        fileName: 'Гайд по съёмке.pdf',
      },
      Buffer.from('%PDF-1.4'),
    );
    expect(file).toMatchObject({ kind: 'file', status: 'ready', sizeBytes: 8 });
    const get = await request(app.getHttpServer()).get(pathOf(file.url!));
    expect(get.status).toBe(200);
    expect(get.headers['content-type']).toContain('application/octet-stream');
    expect(get.headers['content-disposition']).toContain('attachment');
    expect(get.headers['content-disposition']).toContain(
      encodeURIComponent('Гайд по съёмке.pdf'),
    );

    // Неизвестный тип (браузер не знает .psd) тоже можно.
    const psd = await call('post', '/media/uploads', token, {
      kind: 'file',
      contentType: 'application/octet-stream',
      fileName: 'preset.psd',
      sizeBytes: 100,
    });
    expect(psd.status).toBe(201);
    expect(psd.body.upload.url).toMatch(/\.psd\?/);
  });

  it('не принимает исполняемые файлы и страницы, проверяет тип аудио', async () => {
    const token = await creator();
    for (const [contentType, fileName] of [
      ['text/html', 'page.html'],
      ['image/svg+xml', 'logo.svg'],
      ['application/octet-stream', 'setup.exe'],
    ]) {
      const res = await call('post', '/media/uploads', token, {
        kind: 'file',
        contentType,
        fileName,
        sizeBytes: 10,
      });
      expect(res.status).toBe(400);
    }
    const notAudio = await call('post', '/media/uploads', token, {
      kind: 'audio',
      contentType: 'application/pdf',
      fileName: 'a.pdf',
      sizeBytes: 10,
    });
    expect(notAudio.status).toBe(400);
  });
});

describe('YouTube, Vimeo и ссылки в посте', () => {
  it('разбирает ссылки, прячет их в закрытом посте и считает', async () => {
    const token = await creator();
    const audio = await upload(token, {
      kind: 'audio',
      contentType: 'audio/mp4',
      fileName: 'track.m4a',
    });
    const file = await upload(token, {
      kind: 'file',
      contentType: 'application/zip',
      fileName: 'presets.zip',
    });
    const created = await call('post', '/posts', token, {
      title: 'Всё сразу',
      body: 'Текст',
      mediaIds: [audio.id, file.id],
      embeds: [
        { url: 'https://youtu.be/dQw4w9WgXcQ?t=1m30s', title: 'Клип' },
        { url: 'https://vimeo.com/76979871/abcdef1234' },
        { url: 'https://rutube.ru/video/0123456789abcdef0123456789abcdef/' },
        { url: 'https://t.me/crevo_uz', title: 'Наш канал' },
      ],
    });
    expect(created.status).toBe(201);
    const own = postViewSchema.parse(created.body);
    expect(own.embeds.map((e) => e.provider)).toEqual([
      'youtube',
      'vimeo',
      'rutube',
      'link',
    ]);
    expect(own.embeds[0]).toMatchObject({
      externalId: 'dQw4w9WgXcQ',
      startSec: 90,
      title: 'Клип',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90',
      thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    });
    expect(own.embeds[0].playerUrl).toContain(
      'youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    expect(own.embeds[1].playerUrl).toBe(
      'https://player.vimeo.com/video/76979871?dnt=1&h=abcdef1234',
    );
    expect(own.embeds[3]).toMatchObject({
      playerUrl: null,
      title: 'Наш канал',
    });
    expect(own.mediaCount).toEqual({
      image: 0,
      video: 0,
      audio: 1,
      file: 1,
      embed: 3,
      link: 1,
    });

    // Гость: пост для подписчиков закрыт, ссылки и файлы скрыты, но счётчики видны.
    const guest = postViewSchema.parse(
      (await call('get', `/posts/${own.id}`)).body,
    );
    expect(guest.locked).toBe(true);
    expect(guest.embeds).toEqual([]);
    expect(guest.media).toEqual([]);
    expect(guest.mediaCount.embed).toBe(3);

    // Изменение порядка и удаление: список заменяется целиком.
    const patched = await call('patch', `/posts/${own.id}`, token, {
      embeds: [{ url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' }],
    });
    expect(patched.status).toBe(200);
    expect(patched.body.embeds).toHaveLength(1);
    // PATCH без embeds ссылки не трогает.
    const titleOnly = await call('patch', `/posts/${own.id}`, token, {
      title: 'Новое',
    });
    expect(titleOnly.body.embeds).toHaveLength(1);
  });

  it('отклоняет не-ссылки и слишком много ссылок', async () => {
    const token = await creator();
    const bad = await call('post', '/posts', token, {
      title: 'x',
      body: '',
      embeds: [{ url: 'javascript:alert(1)' }],
    });
    expect(bad.status).toBe(400);
    const many = await call('post', '/posts', token, {
      title: 'x',
      body: '',
      embeds: Array.from({ length: 11 }, (_, i) => ({
        url: `https://a.uz/${i}`,
      })),
    });
    expect(many.status).toBe(400);
  });
});

describe('слайд-шоу и разделы главной', () => {
  it('сохраняет вид фото и фильтрует посты по типу', async () => {
    const token = await creator();
    const img = await upload(token, {
      kind: 'image',
      contentType: 'image/jpeg',
      fileName: 'a.jpg',
    });
    const slides = await call('post', '/posts', token, {
      title: 'Слайды',
      body: '',
      visibility: 'public',
      mediaIds: [img.id],
      imageLayout: 'slideshow',
      slideSec: 8,
    });
    expect(slides.status).toBe(201);
    expect(slides.body).toMatchObject({
      imageLayout: 'slideshow',
      slideSec: 8,
    });
    expect(
      (
        await call('post', '/posts', token, {
          title: 'x',
          body: '',
          slideSec: 100,
        })
      ).status,
    ).toBe(400);

    const audio = await upload(token, {
      kind: 'audio',
      contentType: 'audio/mpeg',
      fileName: 'p.mp3',
    });
    await call('post', '/posts', token, {
      title: 'Подкаст',
      body: '',
      visibility: 'public',
      mediaIds: [audio.id],
    });
    await call('post', '/posts', token, {
      title: 'Ютуб',
      body: '',
      visibility: 'public',
      embeds: [{ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }],
    });
    const file = await upload(token, {
      kind: 'file',
      contentType: 'application/pdf',
      fileName: 'a.pdf',
    });
    await call('post', '/posts', token, {
      title: 'Статья с PDF',
      body: 'Текст',
      visibility: 'public',
      mediaIds: [file.id],
      embeds: [{ url: 'https://example.com/article' }],
    });
    const titles = async (kind: string) =>
      (await call('get', `/explore?kind=${kind}`)).body.items.map(
        (p: { title: string }) => p.title,
      );
    expect(await titles('video')).toEqual(['Ютуб']);
    expect(await titles('photo')).toEqual(['Слайды']);
    expect(await titles('audio')).toEqual(['Подкаст']);
    expect(await titles('text')).toEqual(['Статья с PDF']);
  });
});
