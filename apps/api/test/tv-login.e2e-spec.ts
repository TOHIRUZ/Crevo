import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';

let app: INestApplication<App>;
let db: PrismaService;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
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
    'TRUNCATE "TvLogin", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
});

async function call(url: string, body: object, token?: string) {
  let req = request(app.getHttpServer()).post(url);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  const res = await req.send(body);
  return { status: res.status, body: res.body };
}

async function register(email: string): Promise<string> {
  const res = await call('/auth/register', {
    email,
    password: 'password123',
    displayName: 'Зритель',
  });
  expect(res.status).toBe(201);
  return res.body.token;
}

describe('вход на ТВ по коду', () => {
  it('ТВ получает код, зритель подтверждает его на сайте, ТВ получает токен один раз', async () => {
    const start = await call('/auth/tv/start', {});
    expect(start.status).toBe(200);
    const { deviceCode, userCode, verifyUrl, verifyUrlComplete, interval } =
      start.body;
    expect(userCode).toMatch(/^[A-Z0-9]{8}$/);
    expect(verifyUrl).toMatch(/\/tv$/);
    expect(verifyUrlComplete).toBe(`${verifyUrl}?code=${userCode}`);
    expect(interval).toBeGreaterThan(0);

    expect((await call('/auth/tv/poll', { deviceCode })).body).toEqual({
      status: 'pending',
    });

    // Без входа подтвердить нельзя.
    expect((await call('/auth/tv/approve', { code: userCode })).status).toBe(
      401,
    );

    const token = await register('viewer@example.com');
    // Код вводят как удобно: строчными и с дефисом.
    const pretty = `${userCode.slice(0, 4)}-${userCode.slice(4)}`.toLowerCase();
    const ok = await call('/auth/tv/approve', { code: pretty }, token);
    expect(ok.status).toBe(200);

    const done = await call('/auth/tv/poll', { deviceCode });
    expect(done.status).toBe(200);
    expect(done.body.status).toBe('approved');
    expect(done.body.user.email).toBe('viewer@example.com');

    const me = await request(app.getHttpServer())
      .get('/me')
      .set('Authorization', `Bearer ${done.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('viewer@example.com');

    // Повторно токен не выдаётся, и код больше не подтвердить.
    const again = await call('/auth/tv/poll', { deviceCode });
    expect(again.status).toBe(410);
    expect(again.body.error).toBe('code_expired');
    expect(
      (await call('/auth/tv/approve', { code: userCode }, token)).status,
    ).toBe(404);
  });

  it('неверный и просроченный код', async () => {
    const token = await register('viewer@example.com');
    expect(
      (await call('/auth/tv/approve', { code: 'AAAA-AAAA' }, token)).status,
    ).toBe(404);
    expect(
      (await call('/auth/tv/approve', { code: 'ABC' }, token)).status,
    ).toBe(400);

    const start = await call('/auth/tv/start', {});
    await db.tvLogin.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const late = await call(
      '/auth/tv/approve',
      { code: start.body.userCode },
      token,
    );
    expect(late.status).toBe(410);
    expect(
      (await call('/auth/tv/poll', { deviceCode: start.body.deviceCode }))
        .status,
    ).toBe(410);
    expect(
      (await call('/auth/tv/poll', { deviceCode: 'x'.repeat(43) })).status,
    ).toBe(404);
  });

  it('код, подтверждённый одним зрителем, не может забрать другой', async () => {
    const start = await call('/auth/tv/start', {});
    const a = await register('a@example.com');
    const b = await register('b@example.com');
    expect(
      (await call('/auth/tv/approve', { code: start.body.userCode }, a)).status,
    ).toBe(200);
    expect(
      (await call('/auth/tv/approve', { code: start.body.userCode }, b)).status,
    ).toBe(404);
    const done = await call('/auth/tv/poll', {
      deviceCode: start.body.deviceCode,
    });
    expect(done.body.user.email).toBe('a@example.com');
  });
});
