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

describe('лайки и дизлайки', () => {
  it('подписчик ставит, меняет и снимает оценку; счётчики видны в ленте и на странице автора', async () => {
    const { author, fan, lockedId } = await setup();

    let res = await call('put', `/posts/${lockedId}/reaction`, fan, {
      value: 'like',
    });
    expect(res).toEqual({
      status: 200,
      body: expect.objectContaining({
        likes: 1,
        dislikes: 0,
        comments: 0,
        myReaction: 'like',
      }),
    });
    // Повторный лайк не удваивает счётчик.
    await call('put', `/posts/${lockedId}/reaction`, fan, { value: 'like' });
    await call('put', `/posts/${lockedId}/reaction`, author, {
      value: 'dislike',
    });
    res = await call('put', `/posts/${lockedId}/reaction`, fan, {
      value: 'dislike',
    });
    expect(res.body).toMatchObject({
      likes: 0,
      dislikes: 2,
      comments: 0,
      myReaction: 'dislike',
    });

    const feed = await call('get', '/me/feed', fan);
    expect(
      feed.body.items.find((p: { id: string }) => p.id === lockedId).stats,
    ).toMatchObject({
      likes: 0,
      dislikes: 2,
      comments: 0,
      myReaction: 'dislike',
    });

    res = await call('put', `/posts/${lockedId}/reaction`, fan, {
      value: null,
    });
    expect(res.body).toMatchObject({ dislikes: 1, myReaction: null });

    // Гость видит счётчики закрытого поста, но не свою оценку.
    const page = await call('get', '/creators/anna/posts');
    const post = page.body.items.find((p: { id: string }) => p.id === lockedId);
    expect(post.locked).toBe(true);
    expect(post.stats).toMatchObject({
      likes: 0,
      dislikes: 1,
      comments: 0,
      myReaction: null,
    });
  });

  it('без доступа к посту оценить нельзя, публичный пост может оценить любой вошедший', async () => {
    const { stranger, lockedId, openId } = await setup();
    expect(
      await call('put', `/posts/${lockedId}/reaction`, stranger, {
        value: 'like',
      }),
    ).toMatchObject({ status: 403, body: { error: 'post_locked' } });
    expect(
      (
        await call('put', `/posts/${openId}/reaction`, undefined, {
          value: 'like',
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await call('put', `/posts/${openId}/reaction`, stranger, {
          value: 'like',
        })
      ).body.likes,
    ).toBe(1);
    expect(
      (
        await call('put', `/posts/${openId}/reaction`, stranger, {
          value: 'love',
        })
      ).status,
    ).toBe(400);
    expect(
      (await call('put', '/posts/nope/reaction', stranger, { value: 'like' }))
        .status,
    ).toBe(404);
  });
});

describe('комментарии', () => {
  it('подписчик пишет, автор отвечает и удаляет чужой комментарий, счётчик обновляется', async () => {
    const { author, fan, stranger, lockedId } = await setup();

    const first = await call('post', `/posts/${lockedId}/comments`, fan, {
      body: '  Отличный пост!  ',
    });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      body: 'Отличный пост!',
      author: { displayName: 'Фанат', isPostAuthor: false },
      canDelete: true,
    });
    await call('post', `/posts/${lockedId}/comments`, author, {
      body: 'Спасибо!',
    });

    const list = await call('get', `/posts/${lockedId}/comments`, fan);
    expect(list.body.items.map((c: { body: string }) => c.body)).toEqual([
      'Отличный пост!',
      'Спасибо!',
    ]);
    expect(list.body.items[1]).toMatchObject({
      author: { displayName: 'Анна', isPostAuthor: true },
      canDelete: false,
    });

    const post = await call('get', `/posts/${lockedId}`, fan);
    expect(post.body.stats.comments).toBe(2);

    // Чужие без доступа не читают и не пишут.
    expect((await call('get', `/posts/${lockedId}/comments`)).status).toBe(403);
    expect(
      (
        await call('post', `/posts/${lockedId}/comments`, stranger, {
          body: 'привет',
        })
      ).status,
    ).toBe(403);
    // Подписчик не может удалить чужой комментарий, автор поста может.
    const authorComment = list.body.items[1].id as string;
    expect(
      (await call('delete', `/comments/${authorComment}`, fan)).status,
    ).toBe(404);
    expect(
      (await call('delete', `/comments/${first.body.id}`, author)).status,
    ).toBe(204);
    expect(
      (await call('get', `/posts/${lockedId}`, fan)).body.stats.comments,
    ).toBe(1);

    expect(
      (await call('post', `/posts/${lockedId}/comments`, fan, { body: '   ' }))
        .status,
    ).toBe(400);
  });

  it('постраничная выдача и удаление аккаунта стирает комментарии и оценки', async () => {
    const { fan, openId } = await setup();
    for (let i = 1; i <= 3; i++) {
      await call('post', `/posts/${openId}/comments`, fan, { body: `#${i}` });
    }
    await call('put', `/posts/${openId}/reaction`, fan, { value: 'like' });
    const page1 = await call('get', `/posts/${openId}/comments?limit=2`);
    expect(page1.body.items).toHaveLength(2);
    const page2 = await call(
      'get',
      `/posts/${openId}/comments?limit=2&cursor=${page1.body.nextCursor}`,
    );
    expect(page2.body).toMatchObject({
      items: [{ body: '#3' }],
      nextCursor: null,
    });
    expect(page2.body.items[0].canDelete).toBe(false);

    await call('delete', '/me', fan, { password: 'password123' });
    const post = await call('get', `/posts/${openId}`);
    expect(post.body.stats).toMatchObject({
      likes: 0,
      dislikes: 0,
      comments: 0,
      myReaction: null,
    });
  });
});

describe('ответы и лайки комментариев', () => {
  it('ответы собираются в ветку одного уровня, счётчики и лайки видны', async () => {
    const { author, fan, stranger, lockedId, openId } = await setup();
    const top = await call('post', `/posts/${lockedId}/comments`, fan, {
      body: 'Вопрос',
    });
    const reply = await call('post', `/posts/${lockedId}/comments`, author, {
      body: 'Ответ',
      parentId: top.body.id,
    });
    expect(reply.status).toBe(201);
    expect(reply.body).toMatchObject({
      parentId: top.body.id,
      replyCount: 0,
      likes: 0,
      author: { isPostAuthor: true },
    });
    // Ответ на ответ попадает в ту же ветку.
    const nested = await call('post', `/posts/${lockedId}/comments`, fan, {
      body: '@Анна спасибо',
      parentId: reply.body.id,
    });
    expect(nested.body.parentId).toBe(top.body.id);

    // В списке поста только верхний уровень, у него счётчик ответов.
    const list = await call('get', `/posts/${lockedId}/comments`, fan);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({
      id: top.body.id,
      parentId: null,
      replyCount: 2,
    });
    // Счётчик комментариев поста считает и ответы.
    expect(
      (await call('get', `/posts/${lockedId}`, fan)).body.stats.comments,
    ).toBe(3);

    const replies = await call('get', `/comments/${top.body.id}/replies`, fan);
    expect(replies.body.items.map((c: { body: string }) => c.body)).toEqual([
      'Ответ',
      '@Анна спасибо',
    ]);
    // Без доступа к посту ветку не прочитать; ответ к комментарию другого поста нельзя.
    expect(
      (await call('get', `/comments/${top.body.id}/replies`, stranger)).status,
    ).toBe(403);
    expect(
      (
        await call('post', `/posts/${openId}/comments`, fan, {
          body: 'x',
          parentId: top.body.id,
        })
      ).status,
    ).toBe(404);

    // Лайки: повторный не удваивает, лайк автора поста отмечается.
    let like = await call('put', `/comments/${top.body.id}/like`, fan, {
      liked: true,
    });
    expect(like.body).toEqual({
      likes: 1,
      likedByMe: true,
      likedByPostAuthor: false,
    });
    await call('put', `/comments/${top.body.id}/like`, fan, { liked: true });
    like = await call('put', `/comments/${top.body.id}/like`, author, {
      liked: true,
    });
    expect(like.body).toEqual({
      likes: 2,
      likedByMe: true,
      likedByPostAuthor: true,
    });
    const seen = await call('get', `/posts/${lockedId}/comments`, fan);
    expect(seen.body.items[0]).toMatchObject({
      likes: 2,
      likedByMe: true,
      likedByPostAuthor: true,
    });
    like = await call('put', `/comments/${top.body.id}/like`, fan, {
      liked: false,
    });
    expect(like.body).toMatchObject({ likes: 1, likedByMe: false });
    expect(
      (
        await call('put', `/comments/${top.body.id}/like`, stranger, {
          liked: true,
        })
      ).status,
    ).toBe(403);

    // Удаление комментария удаляет ветку.
    await call('delete', `/comments/${top.body.id}`, author);
    expect(
      (await call('get', `/posts/${lockedId}`, fan)).body.stats.comments,
    ).toBe(0);
  });
});
