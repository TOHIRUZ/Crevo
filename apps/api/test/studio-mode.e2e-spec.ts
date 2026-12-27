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
    'TRUNCATE "CourseLesson", "CourseModule", "Course", "Post", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
});

async function call(
  method: 'get' | 'post' | 'patch',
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
    displayName: 'Анна',
  });
  expect(res.status).toBe(201);
  return res.body.token;
}

describe('Режим кабинета автора', () => {
  it('сохраняется при создании страницы, виден автору и скрыт от зрителей', async () => {
    const token = await register('anna@example.com');
    const created = await call('post', '/creators', token, {
      handle: 'anna',
      displayName: 'Анна',
      studioMode: 'courses',
    });
    expect(created.status).toBe(201);

    const me = await call('get', '/me', token);
    expect(me.body.creatorProfile.studioMode).toBe('courses');
    const page = await call('get', '/creators/anna');
    expect(page.status).toBe(200);
    expect(page.body).not.toHaveProperty('studioMode');
  });

  it('без выбора остаётся null, неизвестное значение отклоняется', async () => {
    const token = await register('anna@example.com');
    const base = { handle: 'anna', displayName: 'Анна' };
    const bad = await call('post', '/creators', token, {
      ...base,
      studioMode: 'music',
    });
    expect(bad.status).toBe(400);
    await call('post', '/creators', token, base);
    const studio = await call('get', '/creators/me/studio', token);
    expect(studio.body).toEqual({
      studioMode: null,
      tiers: 0,
      posts: 0,
      publishedPosts: 0,
      lives: 0,
      courses: 0,
      publishedCourses: 0,
      lessons: 0,
      homeworkToReview: 0,
    });
  });

  it('смена режима не трогает опубликованное и считает только своё', async () => {
    const token = await register('anna@example.com');
    await call('post', '/creators', token, {
      handle: 'anna',
      displayName: 'Анна',
      studioMode: 'content',
    });
    const post = await call('post', '/posts', token, {
      title: 'Привет',
      body: 'Текст',
      visibility: 'public',
      draft: false,
    });
    expect(post.status).toBe(201);
    const other = await register('boris@example.com');
    await call('post', '/creators', other, {
      handle: 'boris',
      displayName: 'Борис',
    });

    const changed = await call('patch', '/creators/me', token, {
      studioMode: 'courses',
    });
    expect(changed.status).toBe(200);
    const mine = await call('get', '/creators/me/studio', token);
    expect(mine.body).toMatchObject({
      studioMode: 'courses',
      posts: 1,
      publishedPosts: 1,
    });
    const visible = await call('get', '/creators/anna/posts');
    expect(visible.body.items).toHaveLength(1);
    const theirs = await call('get', '/creators/me/studio', other);
    expect(theirs.body).toMatchObject({ studioMode: null, posts: 0 });
  });

  it('счётчики доступны только автору', async () => {
    expect((await call('get', '/creators/me/studio')).status).toBe(401);
    const token = await register('viewer@example.com');
    expect((await call('get', '/creators/me/studio', token)).status).toBe(403);
  });
});
