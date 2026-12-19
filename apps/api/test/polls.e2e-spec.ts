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
    'TRUNCATE "PollVote", "PollOption", "Poll", "Post", "LessonProgress", "CoursePurchase", "CourseLesson", "CourseModule", "Course", "Media", "SubscriptionEvent", "LedgerEntry", "Payment", "PaymentMethod", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
  );
});

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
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

async function card(token: string) {
  const c = await call('post', '/me/payment-methods', token, {
    provider: 'payme',
    number: '8600123456780001',
    expire: '0329',
  });
  await call('post', `/me/payment-methods/${c.body.id}/verify`, token, {
    code: '666666',
  });
  return c.body.id as string;
}

async function subscribe(
  token: string,
  tierId: string,
  paymentMethodId: string,
) {
  const res = await call('post', `/tiers/${tierId}/subscribe`, token, {
    paymentMethodId,
  });
  expect(res.status).toBe(201);
}

/** Автор с тарифом и курсом: модуль, два урока (первый пробный). */
async function setup(access: 'paid' | 'subscribers' = 'paid') {
  const token = await register('author@example.com');
  await call('post', '/creators', token, {
    handle: 'anna',
    displayName: 'Anna',
  });
  const tier = await call('post', '/creators/me/tiers', token, {
    title: 'Basic',
    priceMonthlyTiyin: 3_000_000,
    level: 1,
  });
  const created = await call('post', '/courses', token, {
    title: 'Узбекская кухня',
    description: 'Плов, лагман и самса',
    access,
    priceTiyin: 20_000_000,
  });
  expect(created.status).toBe(201);
  expect(created.body.draft).toBe(true);
  const courseId = created.body.id as string;
  const moduleId = created.body.modules[0].id as string;
  const l1 = await call('post', `/course-modules/${moduleId}/lessons`, token, {
    title: 'Знакомство',
    body: 'Добро пожаловать',
    isPreview: true,
  });
  expect(l1.status).toBe(201);
  const l2 = await call('post', `/course-modules/${moduleId}/lessons`, token, {
    title: 'Плов',
    body: 'Секрет зирвака',
  });
  const pub = await call('patch', `/courses/${courseId}`, token, {
    draft: false,
  });
  expect(pub.status).toBe(200);
  return {
    token,
    tierId: tier.body.id as string,
    courseId,
    moduleId,
    previewId: l1.body.id as string,
    lessonId: l2.body.id as string,
  };
}

const poll = {
  question: 'Что снять дальше?',
  options: ['Плов', 'Лагман', 'Самса'],
};

describe('опросы', () => {
  it('опрос в посте: голосуют подписчики, итоги после голоса, переголосовать и отозвать', async () => {
    const s = await setup('subscribers');
    const post = await call('post', '/posts', s.token, {
      title: 'Голосуем',
      body: '',
      visibility: 'subscribers',
    });
    const set = await call('put', `/posts/${post.body.id}/poll`, s.token, poll);
    expect(set.status).toBe(200);
    expect(set.body.canManage).toBe(true);
    expect(set.body.options.map((o: { votes: number }) => o.votes)).toEqual([
      0, 0, 0,
    ]);
    const pollId = set.body.id as string;
    const [a, b] = set.body.options.map((o: { id: string }) => o.id);

    // Гость видит, что опрос есть, но не сам опрос.
    const guest = await call('get', `/posts/${post.body.id}`);
    expect(guest.body.locked).toBe(true);
    expect(guest.body.poll).toBeNull();
    expect(guest.body.hasPoll).toBe(true);

    const fan = await register('fan@example.com');
    expect(
      (await call('put', `/polls/${pollId}/vote`, fan, { optionIds: [a] }))
        .status,
    ).toBe(403);
    await subscribe(fan, s.tierId, await card(fan));

    const before = await call('get', `/posts/${post.body.id}`, fan);
    expect(before.body.poll.canVote).toBe(true);
    expect(before.body.poll.voters).toBeNull();
    expect(before.body.poll.options[0].votes).toBeNull();

    const two = await call('put', `/polls/${pollId}/vote`, fan, {
      optionIds: [a, b],
    });
    expect(two.status).toBe(400);
    const v = await call('put', `/polls/${pollId}/vote`, fan, {
      optionIds: [a],
    });
    expect(v.status).toBe(200);
    expect(v.body.voters).toBe(1);
    expect(v.body.options[0]).toMatchObject({ votes: 1, mine: true });
    const again = await call('put', `/polls/${pollId}/vote`, fan, {
      optionIds: [b],
    });
    expect(again.body.options.map((o: { votes: number }) => o.votes)).toEqual([
      0, 1, 0,
    ]);

    // В ленте опрос тоже приходит.
    const feed = await call('get', '/me/feed', fan);
    expect(feed.body.items[0].poll.options[1].mine).toBe(true);

    // С голосами вопрос заменить нельзя, автор сам не голосует.
    expect(
      (await call('put', `/posts/${post.body.id}/poll`, s.token, poll)).status,
    ).toBe(409);
    expect(
      (await call('put', `/polls/${pollId}/vote`, s.token, { optionIds: [a] }))
        .status,
    ).toBe(400);

    const off = await call('put', `/polls/${pollId}/vote`, fan, {
      optionIds: [],
    });
    expect(off.body.voters).toBeNull();
    expect(off.body.options.every((o: { mine: boolean }) => !o.mine)).toBe(
      true,
    );
  });

  it('закрытый опрос: голосовать нельзя, итоги видны всем с доступом', async () => {
    const s = await setup('subscribers');
    const post = await call('post', '/posts', s.token, {
      title: 'Открытый пост',
      body: 'для всех',
      visibility: 'public',
    });
    const set = await call('put', `/posts/${post.body.id}/poll`, s.token, {
      ...poll,
      multiple: true,
    });
    const pollId = set.body.id as string;
    const ids = set.body.options.map((o: { id: string }) => o.id);
    const fan = await register('fan@example.com');
    const v = await call('put', `/polls/${pollId}/vote`, fan, {
      optionIds: [ids[0], ids[2]],
    });
    expect(v.status).toBe(200);
    expect(v.body.voters).toBe(1);

    const other = await register('other@example.com');
    const closed = await call('post', `/polls/${pollId}/close`, s.token);
    expect(closed.body.closed).toBe(true);
    const late = await call('put', `/polls/${pollId}/vote`, other, {
      optionIds: [ids[1]],
    });
    expect(late.status).toBe(409);
    const view = await call('get', `/posts/${post.body.id}`, other);
    expect(view.body.poll.canVote).toBe(false);
    expect(
      view.body.poll.options.map((o: { votes: number }) => o.votes),
    ).toEqual([1, 0, 1]);
    expect((await call('post', `/polls/${pollId}/close`, fan)).status).toBe(
      403,
    );
  });

  it('опросы курса: голосуют ученики, а не те, кто видит только пробный урок', async () => {
    const s = await setup('paid');
    const bad = await call('post', `/courses/${s.courseId}/polls`, s.token, {
      question: 'Повторы?',
      options: ['Да', 'да'],
    });
    expect(bad.status).toBe(400);
    const p1 = await call(
      'post',
      `/courses/${s.courseId}/polls`,
      s.token,
      poll,
    );
    expect(p1.status).toBe(201);
    const p2 = await call('post', `/courses/${s.courseId}/polls`, s.token, {
      question: 'Удобно ли время эфиров?',
      options: ['Утро', 'Вечер'],
    });

    const fan = await register('fan@example.com');
    const locked = await call('get', `/courses/${s.courseId}/polls`, fan);
    expect(locked.body).toEqual({ items: [], locked: true });
    expect(
      (
        await call('put', `/polls/${p1.body.id}/vote`, fan, {
          optionIds: [p1.body.options[0].id],
        })
      ).status,
    ).toBe(403);

    await call('post', `/courses/${s.courseId}/purchase`, fan, {
      paymentMethodId: await card(fan),
    });
    const list = await call('get', `/courses/${s.courseId}/polls`, fan);
    expect(list.body.locked).toBe(false);
    expect(list.body.items.map((p: { id: string }) => p.id)).toEqual([
      p2.body.id,
      p1.body.id,
    ]);
    const v = await call('put', `/polls/${p1.body.id}/vote`, fan, {
      optionIds: [p1.body.options[2].id],
    });
    expect(v.status).toBe(200);
    expect(v.body.options[2].votes).toBe(1);

    const owner = await call('get', `/courses/${s.courseId}/polls`, s.token);
    expect(owner.body.items[1].voters).toBe(1);

    expect((await call('delete', `/polls/${p1.body.id}`, fan)).status).toBe(
      403,
    );
    expect((await call('delete', `/polls/${p1.body.id}`, s.token)).status).toBe(
      204,
    );
    const after = await call('get', `/courses/${s.courseId}/polls`, fan);
    expect(after.body.items).toHaveLength(1);
  });
});
