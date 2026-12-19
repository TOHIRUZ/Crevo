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
    'TRUNCATE "QuizAttempt", "HomeworkFile", "HomeworkSubmission", "LessonProgress", "CoursePurchase", "CourseLesson", "CourseModule", "Course", "Media", "SubscriptionEvent", "LedgerEntry", "Payment", "PaymentMethod", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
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

describe('тесты и домашние задания', () => {
  const quiz = {
    passPercent: 60,
    questions: [
      {
        id: 'q1',
        text: 'Главный ингредиент плова?',
        multiple: false,
        options: [
          { id: 'a', text: 'Рис', correct: true },
          { id: 'b', text: 'Гречка', correct: false },
        ],
      },
      {
        id: 'q2',
        text: 'Что кладут в зирвак?',
        multiple: true,
        options: [
          { id: 'a', text: 'Морковь', correct: true },
          { id: 'b', text: 'Лук', correct: true },
          { id: 'c', text: 'Сахар', correct: false },
        ],
      },
    ],
  };

  it('тест: без верных ответов у ученика, автопроверка, сдача отмечает урок', async () => {
    const { token, lessonId, courseId } = await setup('paid');
    const bad = await call('patch', `/lessons/${lessonId}`, token, {
      quiz: {
        ...quiz,
        questions: [
          {
            ...quiz.questions[0],
            options: [
              { id: 'a', text: 'x', correct: false },
              { id: 'b', text: 'y', correct: false },
            ],
          },
        ],
      },
    });
    expect(bad.status).toBe(400);
    const saved = await call('patch', `/lessons/${lessonId}`, token, {
      quiz,
      homework: 'Приготовьте плов и пришлите фото',
    });
    expect(saved.status).toBe(200);
    // Автор видит верные ответы.
    expect(saved.body.quiz.questions[0].options[0].correct).toBe(true);

    const student = await register('student@example.com');
    // Урок закрыт: ни теста, ни задания, но в оглавлении видно, что они есть.
    const locked = await call('get', `/lessons/${lessonId}`, student);
    expect(locked.body.quiz).toBeNull();
    expect(locked.body.homework).toBeNull();
    expect(locked.body.hasQuiz).toBe(true);
    expect(locked.body.hasHomework).toBe(true);
    const denied = await call(
      'post',
      `/lessons/${lessonId}/quiz/attempts`,
      student,
      { answers: {} },
    );
    expect(denied.status).toBe(403);

    const pm = await card(student);
    const buy = await call('post', `/courses/${courseId}/purchase`, student, {
      paymentMethodId: pm,
    });
    expect(buy.status).toBe(201);

    const open = await call('get', `/lessons/${lessonId}`, student);
    expect(open.body.quiz.questions[0].options[0].correct).toBeUndefined();
    expect(open.body.quiz.best).toBeNull();
    expect(open.body.homework.prompt).toContain('плов');

    const fail = await call(
      'post',
      `/lessons/${lessonId}/quiz/attempts`,
      student,
      {
        answers: { q1: ['a'], q2: ['a'] },
      },
    );
    expect(fail.status).toBe(200);
    expect(fail.body).toMatchObject({
      correct: 1,
      total: 2,
      scorePercent: 50,
      passed: false,
      attempts: 1,
    });
    expect(fail.body.results).toEqual([
      { questionId: 'q1', correct: true },
      { questionId: 'q2', correct: false },
    ]);
    const pass = await call(
      'post',
      `/lessons/${lessonId}/quiz/attempts`,
      student,
      {
        answers: { q1: ['a'], q2: ['b', 'a'] },
      },
    );
    expect(pass.body).toMatchObject({
      scorePercent: 100,
      passed: true,
      attempts: 2,
      lessonCompleted: true,
    });
    // Более слабая попытка после сдачи не портит лучший результат.
    const worse = await call(
      'post',
      `/lessons/${lessonId}/quiz/attempts`,
      student,
      { answers: {} },
    );
    expect(worse.body.best).toMatchObject({ scorePercent: 100, passed: true });

    const course = await call('get', `/courses/${courseId}`, student);
    const outline = course.body.modules[0].lessons[1];
    expect(outline).toMatchObject({
      myQuizPassed: true,
      myProgress: { completed: true },
    });
  });

  it('домашнее задание: файл, проверка автором, пересдача, принятую менять нельзя', async () => {
    const { token, lessonId, courseId } = await setup('paid');
    await call('patch', `/lessons/${lessonId}`, token, {
      homework: 'Пришлите фото плова',
    });
    const student = await register('student@example.com');
    const pm = await card(student);
    await call('post', `/courses/${courseId}/purchase`, student, {
      paymentMethodId: pm,
    });

    const empty = await call('put', `/lessons/${lessonId}/homework`, student, {
      text: '',
    });
    expect(empty.status).toBe(400);

    const bytes = Buffer.from('fake-jpeg');
    const ticket = await call('post', '/homework/uploads', student, {
      contentType: 'image/jpeg',
      sizeBytes: bytes.length,
      fileName: 'plov.jpg',
    });
    expect(ticket.status).toBe(201);
    const fileId = ticket.body.file.id as string;
    // Незагруженный файл сдать нельзя.
    const early = await call('put', `/lessons/${lessonId}/homework`, student, {
      fileIds: [fileId],
    });
    expect(early.status).toBe(400);
    const u = new URL(ticket.body.upload.url);
    const put = await request(app.getHttpServer())
      .put(u.pathname + u.search)
      .set('Content-Type', 'image/jpeg')
      .send(bytes);
    expect(put.status).toBe(200);
    const done = await call(
      'post',
      `/homework/files/${fileId}/complete`,
      student,
    );
    expect(done.status).toBe(200);
    expect(done.body.url).toBeTruthy();

    const sub = await call('put', `/lessons/${lessonId}/homework`, student, {
      text: 'Вот мой плов',
      fileIds: [fileId],
    });
    expect(sub.status).toBe(200);
    expect(sub.body).toMatchObject({
      status: 'submitted',
      text: 'Вот мой плов',
    });
    expect(sub.body.files).toHaveLength(1);

    // Чужой ученик не может прикрепить этот файл.
    const other = await register('other@example.com');
    const otherPm = await card(other);
    await call('post', `/courses/${courseId}/purchase`, other, {
      paymentMethodId: otherPm,
    });
    const steal = await call('put', `/lessons/${lessonId}/homework`, other, {
      fileIds: [fileId],
    });
    expect(steal.status).toBe(400);

    const list = await call('get', '/studio/homework?status=submitted', token);
    expect(list.status).toBe(200);
    expect(list.body.pending).toBe(1);
    expect(list.body.items[0]).toMatchObject({
      id: sub.body.id,
      student: { displayName: 'student' },
      lesson: { id: lessonId, homework: 'Пришлите фото плова' },
    });
    // Ученик не видит студию.
    expect((await call('get', '/studio/homework', student)).status).toBe(403);

    const ret = await call('patch', `/homework/${sub.body.id}`, token, {
      status: 'returned',
      feedback: 'Рис переварен',
    });
    expect(ret.body).toMatchObject({
      status: 'returned',
      feedback: 'Рис переварен',
    });
    const seen = await call('get', `/lessons/${lessonId}`, student);
    expect(seen.body.homework.submission).toMatchObject({
      status: 'returned',
      feedback: 'Рис переварен',
    });
    expect(seen.body.myHomework).toBe('returned');

    // Пересдача без файла: файл удаляется.
    const again = await call('put', `/lessons/${lessonId}/homework`, student, {
      text: 'Исправил',
    });
    expect(again.body).toMatchObject({ status: 'submitted', files: [] });
    expect(await db.homeworkFile.count()).toBe(0);

    await call('patch', `/homework/${sub.body.id}`, token, {
      status: 'accepted',
    });
    const after = await call('get', `/lessons/${lessonId}`, student);
    expect(after.body.myProgress.completed).toBe(true);
    const locked = await call('put', `/lessons/${lessonId}/homework`, student, {
      text: 'ещё',
    });
    expect(locked.status).toBe(409);
    expect(locked.body.error).toBe('homework_accepted');
  });
});
