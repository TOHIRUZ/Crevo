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
    'TRUNCATE "LiveStream", "CourseLesson", "CourseModule", "Course", "Media", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
});

async function call(
  method: 'get' | 'post',
  url: string,
  token?: string,
  body?: object,
) {
  let req = request(app.getHttpServer())[method](url);
  if (token) req = req.set('Authorization', `Bearer ${token}`);
  const res = body ? await req.send(body) : await req;
  return { status: res.status, body: res.body };
}

async function creator(email: string, handle: string) {
  const reg = await call('post', '/auth/register', undefined, {
    email,
    password: 'password123',
    displayName: handle,
  });
  const token: string = reg.body.token;
  await call('post', '/creators', token, { handle, displayName: handle });
  return token;
}

describe('GET /seo/sitemap', () => {
  it('lists creators and only published posts, without content', async () => {
    const anna = await creator('anna@example.com', 'anna');
    const open = await call('post', '/posts', anna, {
      title: 'Открытый',
      body: 'для всех',
      visibility: 'public',
    });
    const locked = await call('post', '/posts', anna, {
      title: 'Закрытый',
      body: 'секрет',
      visibility: 'subscribers',
    });
    const draft = await call('post', '/posts', anna, {
      title: 'Черновик',
      body: 'x',
      visibility: 'public',
      draft: true,
    });
    const later = await call('post', '/posts', anna, {
      title: 'Потом',
      body: 'x',
      visibility: 'public',
      publishedAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect([open.status, locked.status, draft.status, later.status]).toEqual([
      201, 201, 201, 201,
    ]);

    const gone = await creator('gone@example.com', 'gone');
    await call('post', '/posts', gone, {
      title: 'x',
      body: 'x',
      visibility: 'public',
    });
    await db.creatorProfile.update({
      where: { handle: 'gone' },
      data: { deletedAt: new Date() },
    });

    const res = await call('get', '/seo/sitemap');
    expect(res.status).toBe(200);
    expect(res.body.creators.map((c: { handle: string }) => c.handle)).toEqual([
      'anna',
    ]);
    const ids = res.body.posts.map((p: { id: string }) => p.id).sort();
    expect(ids).toEqual([open.body.id, locked.body.id].sort());
    expect(JSON.stringify(res.body)).not.toContain('секрет');
  });

  it('lists published courses, preview lessons and upcoming/live streams', async () => {
    await creator('anna@example.com', 'anna');
    const profile = await db.creatorProfile.findUniqueOrThrow({
      where: { handle: 'anna' },
    });
    const course = async (title: string, draft: boolean) => {
      const c = await db.course.create({
        data: {
          creatorId: profile.id,
          title,
          access: 'paid',
          priceTiyin: 10_000_000,
          draft,
          publishedAt: draft ? null : new Date(),
        },
      });
      const m = await db.courseModule.create({
        data: { courseId: c.id, title: 'Модуль' },
      });
      const [preview, locked] = await Promise.all(
        [true, false].map((isPreview) =>
          db.courseLesson.create({
            data: {
              courseId: c.id,
              moduleId: m.id,
              title: 'Урок',
              body: 'секрет урока',
              isPreview,
            },
          }),
        ),
      );
      return { c, preview: preview!, locked: locked! };
    };
    const pub = await course('Курс', false);
    const draft = await course('Черновик', true);
    const live = async (status: 'scheduled' | 'live' | 'ended') =>
      (
        await db.liveStream.create({
          data: { creatorId: profile.id, title: status, status },
        })
      ).id;
    const [scheduled, onAir, ended] = [
      await live('scheduled'),
      await live('live'),
      await live('ended'),
    ];

    const res = await call('get', '/seo/sitemap');
    expect(res.status).toBe(200);
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();
    expect(ids(res.body.courses)).toEqual([pub.c.id]);
    expect(ids(res.body.lessons)).toEqual([pub.preview.id]);
    expect(ids(res.body.lives)).toEqual([scheduled, onAir].sort());
    expect(JSON.stringify(res.body)).not.toContain('секрет');
    expect(JSON.stringify(res.body)).not.toContain(draft.c.id);
    expect(JSON.stringify(res.body)).not.toContain(pub.locked.id);
    expect(JSON.stringify(res.body)).not.toContain(ended);
  });
});
