import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { FakeCardGateway } from '../src/payments/fake.gateway.js';
import { PAYMENT_GATEWAYS, type GatewayMap } from '../src/payments/gateway.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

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
  await db.$executeRawUnsafe(
    'TRUNCATE "LessonProgress", "CoursePurchase", "CourseLesson", "CourseModule", "Course", "Media", "SubscriptionEvent", "LedgerEntry", "Payment", "PaymentMethod", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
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

describe('онлайн-курсы', () => {
  it('черновик виден только автору; пустой курс не публикуется', async () => {
    const token = await register('author@example.com');
    await call('post', '/creators', token, {
      handle: 'anna',
      displayName: 'Anna',
    });
    const c = await call('post', '/courses', token, {
      title: 'Курс',
      access: 'free',
    });
    expect((await call('get', `/courses/${c.body.id}`)).status).toBe(404);
    expect((await call('get', `/courses/${c.body.id}`, token)).status).toBe(
      200,
    );
    const pub = await call('patch', `/courses/${c.body.id}`, token, {
      draft: false,
    });
    expect(pub.body.error).toBe('course_empty');
    // Платный курс без цены нельзя.
    const bad = await call('post', '/courses', token, {
      title: 'x',
      access: 'paid',
    });
    expect(bad.status).toBe(400);
  });

  it('платный курс: гостю открыт только пробный урок, покупка открывает всё', async () => {
    const s = await setup();
    const guest = await call('get', `/courses/${s.courseId}`);
    expect(guest.body).toMatchObject({
      locked: true,
      accessReason: 'login_required',
      lessonCount: 2,
      previewCount: 1,
      priceTiyin: 20_000_000,
    });
    expect(
      guest.body.modules[0].lessons.map((l: { locked: boolean }) => l.locked),
    ).toEqual([false, true]);
    const preview = await call('get', `/lessons/${s.previewId}`);
    expect(preview.body).toMatchObject({
      body: 'Добро пожаловать',
      accessReason: 'preview',
      number: 1,
      total: 2,
      nextLessonId: s.lessonId,
    });

    const fan = await register('fan@example.com');
    const locked = await call('get', `/lessons/${s.lessonId}`, fan);
    expect(locked.body).toMatchObject({
      locked: true,
      body: null,
      media: [],
      accessReason: 'purchase_required',
    });
    expect(
      (
        await call('put', `/lessons/${s.lessonId}/progress`, fan, {
          completed: true,
        })
      ).status,
    ).toBe(403);

    // Подписка не открывает платный курс.
    const method = await card(fan);
    await subscribe(fan, s.tierId, method);
    expect((await call('get', `/lessons/${s.lessonId}`, fan)).body.locked).toBe(
      true,
    );

    const buy = await call('post', `/courses/${s.courseId}/purchase`, fan, {
      paymentMethodId: method,
    });
    expect(buy.status).toBe(201);
    expect(buy.body.payment).toMatchObject({
      kind: 'course_purchase',
      status: 'succeeded',
      amountTiyin: 20_000_000,
    });
    const open = await call('get', `/lessons/${s.lessonId}`, fan);
    expect(open.body).toMatchObject({
      locked: false,
      body: 'Секрет зирвака',
      accessReason: 'purchased',
    });
    expect(
      (
        await call('post', `/courses/${s.courseId}/purchase`, fan, {
          paymentMethodId: method,
        })
      ).body.error,
    ).toBe('already_has_access');

    // Доход автору с покупки курса.
    const e = (await call('get', '/creators/me/earnings', s.token)).body;
    expect(e.recent[0]).toMatchObject({
      kind: 'course_purchase',
      courseTitle: 'Узбекская кухня',
    });

    // Купленный курс нельзя удалить или спрятать.
    expect(
      (await call('delete', `/courses/${s.courseId}`, s.token)).body.error,
    ).toBe('course_has_students');
    expect(
      (await call('patch', `/courses/${s.courseId}`, s.token, { draft: true }))
        .body.error,
    ).toBe('course_has_students');
  });

  it('прогресс: досмотр 90% или отметка вручную, «Мои курсы» с уроком для продолжения', async () => {
    const s = await setup('subscribers');
    const fan = await register('fan@example.com');
    await subscribe(fan, s.tierId, await card(fan));

    const p1 = await call('put', `/lessons/${s.previewId}/progress`, fan, {
      positionSec: 95,
      durationSec: 100,
    });
    expect(p1.body.completed).toBe(true);
    const p2 = await call('put', `/lessons/${s.lessonId}/progress`, fan, {
      positionSec: 10,
      durationSec: 100,
    });
    expect(p2.body.completed).toBe(false);

    const mine = await call('get', '/me/courses', fan);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0]).toMatchObject({
      id: s.courseId,
      accessReason: 'subscribed',
      students: 1,
      myProgress: { completed: 1, total: 2, nextLessonId: s.lessonId },
    });

    await call('put', `/lessons/${s.lessonId}/progress`, fan, {
      completed: true,
    });
    const done = await call('get', `/courses/${s.courseId}`, fan);
    expect(done.body.myProgress).toMatchObject({
      completed: 2,
      total: 2,
      nextLessonId: null,
    });
    await call('put', `/lessons/${s.lessonId}/progress`, fan, {
      completed: false,
    });
    expect(
      (await call('get', `/courses/${s.courseId}`, fan)).body.myProgress
        .completed,
    ).toBe(1);
  });

  it('автор: модули, порядок уроков, удаление урока; каталог и страница автора', async () => {
    const s = await setup('paid');
    const m2 = await call('post', `/courses/${s.courseId}/modules`, s.token, {
      title: 'Выпечка',
    });
    const mod2 = m2.body.modules[1].id as string;
    // Переносим «Плов» во второй модуль и ставим его первым модулем.
    const re = await call('put', `/courses/${s.courseId}/outline`, s.token, {
      modules: [
        { id: mod2, lessonIds: [s.lessonId] },
        { id: s.moduleId, lessonIds: [s.previewId] },
      ],
    });
    expect(re.status).toBe(200);
    expect(re.body.modules.map((m: { title: string }) => m.title)).toEqual([
      'Выпечка',
      'Модуль 1',
    ]);
    expect(re.body.modules[0].lessons[0].id).toBe(s.lessonId);
    // Неполный список уроков: ошибка.
    const bad = await call('put', `/courses/${s.courseId}/outline`, s.token, {
      modules: [
        { id: mod2, lessonIds: [] },
        { id: s.moduleId, lessonIds: [s.previewId] },
      ],
    });
    expect(bad.body.error).toBe('outline_mismatch');

    const cat = await call('get', '/courses?q=кухня');
    expect(cat.body.items.map((c: { id: string }) => c.id)).toEqual([
      s.courseId,
    ]);
    expect(
      (await call('get', '/creators/anna/courses')).body.items,
    ).toHaveLength(1);

    // Чужой автор не может менять курс.
    const other = await register('other@example.com');
    await call('post', '/creators', other, {
      handle: 'bob',
      displayName: 'Bob',
    });
    expect(
      (await call('patch', `/lessons/${s.lessonId}`, other, { title: 'x' }))
        .status,
    ).toBe(404);

    // Удалили все уроки: курс снова черновик.
    await call('delete', `/lessons/${s.lessonId}`, s.token);
    await call('delete', `/lessons/${s.previewId}`, s.token);
    expect((await call('get', `/courses/${s.courseId}`)).status).toBe(404);
    expect(
      (await call('delete', `/courses/${s.courseId}`, s.token)).status,
    ).toBe(204);
  });
});
