import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { ConversationView, DirectMessageView } from '@crevo/shared';
import { AppModule } from '../src/app.module.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';
import {
  PUSH_SENDER,
  type PushMessage,
  type PushSender,
  type PushTicket,
} from '../src/notifications/push.sender.js';
import { FakeCardGateway } from '../src/payments/fake.gateway.js';
import { PAYMENT_GATEWAYS, type GatewayMap } from '../src/payments/gateway.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';

class FakePush implements PushSender {
  sent: PushMessage[] = [];
  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    this.sent.push(...messages);
    return messages.map(() => ({ status: 'ok', id: 't' }));
  }
}

const gateways: GatewayMap = new Map([
  ['payme', new FakeCardGateway('payme')],
  ['click', new FakeCardGateway('click')],
]);
const push = new FakePush();

let app: INestApplication<App>;
let db: PrismaService;
let notifications: NotificationsService;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PAYMENT_GATEWAYS)
    .useValue(gateways)
    .overrideProvider(PUSH_SENDER)
    .useValue(push)
    .compile();
  app = moduleRef.createNestApplication();
  await app.init();
  db = app.get(PrismaService);
  notifications = app.get(NotificationsService);
  // Фоновые пуши в тестах мешали бы очистке базы: проверяем sendMessage напрямую.
  vi.spyOn(notifications, 'messageSoon').mockImplementation(() => undefined);
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  push.sent = [];
  await truncate(
    db,
    'TRUNCATE "Report", "AdminAction", "Conversation", "MessageContent", "DirectMessage", "LedgerEntry", "Payment", "PaymentMethod", "Media", "Post", "Subscription", "Tier", "CreatorProfile", "User" RESTART IDENTITY CASCADE',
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

async function register(name: string) {
  const res = await call('post', '/auth/register', undefined, {
    email: `${name}@example.com`,
    password: 'password123',
    displayName: name,
  });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, id: res.body.user.id as string };
}

async function author(handle = 'anna') {
  const user = await register(handle);
  const creator = await call('post', '/creators', user.token, {
    handle,
    displayName: handle.toUpperCase(),
  });
  const tiers: string[] = [];
  for (const level of [1, 2]) {
    const t = await call('post', '/creators/me/tiers', user.token, {
      title: `T${level}`,
      priceMonthlyTiyin: 1_000_000 * level,
      level,
    });
    tiers.push(t.body.id);
  }
  return { ...user, creatorId: creator.body.id as string, tiers };
}
type Author = Awaited<ReturnType<typeof author>>;

async function subscriber(name: string, a: Author, level = 0) {
  const user = await register(name);
  await db.subscription.create({
    data: {
      subscriberId: user.id,
      creatorId: a.creatorId,
      tierId: a.tiers[level],
      status: 'active',
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 86_400_000),
    },
  });
  return user;
}

const expire = (userId: string) =>
  db.subscription.updateMany({
    where: { subscriberId: userId },
    data: { status: 'expired', currentPeriodEnd: new Date(0) },
  });

async function openAs(token: string, body: object) {
  const res = await call('post', '/conversations', token, body);
  expect(res.status).toBe(200);
  return res.body as ConversationView;
}
const send = (token: string, id: string, body: object) =>
  call('post', `/conversations/${id}/messages`, token, body);
const messages = async (token: string, id: string, q = '') =>
  (await call('get', `/conversations/${id}/messages${q}`, token)).body as {
    messages: DirectMessageView[];
    hasMore: boolean;
    deletedIds: string[];
    peerReadAt: string | null;
    writeBlock: string | null;
  };

async function card(token: string, number = '8600123456780001') {
  const c = await call('post', '/me/payment-methods', token, {
    provider: 'payme',
    number,
    expire: '0329',
  });
  await call('post', `/me/payment-methods/${c.body.id}/verify`, token, {
    code: '666666',
  });
  return c.body.id as string;
}

async function uploadImage(token: string) {
  const ticket = await call('post', '/media/uploads', token, {
    kind: 'image',
    contentType: 'image/jpeg',
    sizeBytes: 5,
    fileName: 'a.jpg',
  });
  const url = new URL(ticket.body.upload.url);
  await request(app.getHttpServer())
    .put(url.pathname + url.search)
    .set('Content-Type', 'image/jpeg')
    .send(Buffer.from('photo'))
    .expect(200);
  await call('post', `/media/${ticket.body.media.id}/complete`, token);
  return ticket.body.media.id as string;
}

describe('переписка', () => {
  it('подписчик пишет автору, автор отвечает; непрочитанное и отметка о прочтении', async () => {
    const a = await author();
    const fan = await subscriber('fan', a);
    const conv = await openAs(fan.token, { creatorId: a.creatorId });
    expect(conv).toMatchObject({
      side: 'fan',
      writeBlock: null,
      last: null,
      peer: { name: 'ANNA', handle: 'anna' },
    });
    // Повторное открытие возвращает ту же переписку; пустой в списке нет.
    expect((await openAs(fan.token, { creatorId: a.creatorId })).id).toBe(
      conv.id,
    );
    expect((await call('get', '/conversations', fan.token)).body.items).toEqual(
      [],
    );

    expect((await send(fan.token, conv.id, { text: '  ' })).status).toBe(400);
    const sent = await send(fan.token, conv.id, { text: 'Привет!' });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({ mine: true, text: 'Привет!' });

    expect((await call('get', '/conversations/unread', a.token)).body).toEqual({
      fan: 0,
      creator: 1,
    });
    const list = (await call('get', '/conversations?as=creator', a.token)).body
      .items as ConversationView[];
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: conv.id,
      side: 'creator',
      unread: 1,
      peer: { name: 'fan', tierTitle: 'T1' },
      last: { mine: false, text: 'Привет!' },
    });
    expect((await messages(a.token, conv.id)).messages[0].mine).toBe(false);

    await call('post', `/conversations/${conv.id}/read`, a.token, {
      messageId: sent.body.id,
    });
    expect((await call('get', '/conversations/unread', a.token)).body).toEqual({
      fan: 0,
      creator: 0,
    });
    expect((await messages(fan.token, conv.id)).peerReadAt).toBe(
      sent.body.createdAt,
    );

    const reply = await send(a.token, conv.id, { text: 'И вам привет' });
    expect(reply.status).toBe(201);
    const fresh = await messages(fan.token, conv.id, `?after=${sent.body.id}`);
    expect(fresh.messages.map((m) => m.text)).toContain('И вам привет');
    expect(
      (await call('get', '/conversations/unread', fan.token)).body.fan,
    ).toBe(1);
  });

  it('без подписки нельзя начать и продолжить, история остаётся; чужим 404', async () => {
    const a = await author();
    const guest = await register('guest');
    const denied = await call('post', '/conversations', guest.token, {
      creatorId: a.creatorId,
    });
    expect(denied).toMatchObject({
      status: 403,
      body: { error: 'subscription_required' },
    });
    expect(
      (await call('post', '/conversations', a.token, { userId: guest.id }))
        .status,
    ).toBe(404);
    expect(
      (
        await call('post', '/conversations', a.token, {
          creatorId: a.creatorId,
        })
      ).body.error,
    ).toBe('cannot_message_self');

    const fan = await subscriber('fan', a);
    const conv = await openAs(fan.token, { creatorId: a.creatorId });
    await send(fan.token, conv.id, { text: 'раз' });
    await expire(fan.id);
    expect((await send(fan.token, conv.id, { text: 'два' })).body.error).toBe(
      'subscription_required',
    );
    const page = await messages(fan.token, conv.id);
    expect(page.messages).toHaveLength(1);
    expect(page.writeBlock).toBe('subscription_required');
    // Автор может ответить ушедшему подписчику в начатой переписке.
    expect((await send(a.token, conv.id, { text: 'вернитесь' })).status).toBe(
      201,
    );

    const b = await author('boris');
    for (const token of [guest.token, b.token]) {
      expect(
        (await call('get', `/conversations/${conv.id}/messages`, token)).status,
      ).toBe(404);
      expect((await send(token, conv.id, { text: 'x' })).status).toBe(404);
    }
    expect((await call('get', '/conversations')).status).toBe(401);
  });

  it('автор закрывает сообщения; блокировка с любой стороны; лимит в минуту', async () => {
    const a = await author();
    const fan = await subscriber('fan', a);
    const conv = await openAs(fan.token, { creatorId: a.creatorId });
    await call('patch', '/creators/me/message-settings', a.token, {
      acceptMessages: false,
    });
    expect((await call('get', '/creators/anna')).body.acceptMessages).toBe(
      false,
    );
    expect((await send(fan.token, conv.id, { text: 'x' })).body.error).toBe(
      'messages_closed',
    );
    expect((await send(a.token, conv.id, { text: 'x' })).status).toBe(201);
    await call('patch', '/creators/me/message-settings', a.token, {
      acceptMessages: true,
    });

    await call('patch', `/conversations/${conv.id}`, fan.token, {
      blocked: true,
    });
    expect((await send(a.token, conv.id, { text: 'x' })).body.error).toBe(
      'blocked',
    );
    expect((await send(fan.token, conv.id, { text: 'x' })).body.error).toBe(
      'blocked_by_me',
    );
    await call('patch', `/conversations/${conv.id}`, fan.token, {
      blocked: false,
    });
    for (let i = 0; i < 20; i++)
      expect((await send(fan.token, conv.id, { text: `${i}` })).status).toBe(
        201,
      );
    expect(await send(fan.token, conv.id, { text: 'x' })).toMatchObject({
      status: 429,
      body: { error: 'messages_too_fast' },
    });
  });

  it('листает старые сообщения без пропусков и отдаёт удалённые', async () => {
    const a = await author();
    const fan = await subscriber('fan', a);
    const conv = await openAs(fan.token, { creatorId: a.creatorId });
    const at = new Date();
    // Одинаковое время у всех: порядок держится на id.
    for (let i = 0; i < 65; i++)
      await db.directMessage.create({
        data: {
          conversation: { connect: { id: conv.id } },
          fromCreator: true,
          createdAt: at,
          content: { create: { senderId: a.id, creatorId: a.creatorId } },
        },
      });
    const seen: string[] = [];
    let q = '';
    for (;;) {
      const page = await messages(fan.token, conv.id, q);
      seen.unshift(...page.messages.map((m) => m.id));
      if (!page.hasMore) break;
      q = `?before=${page.messages[0].id}`;
    }
    expect(new Set(seen).size).toBe(65);

    const mine = await send(fan.token, conv.id, { text: 'ошибка' });
    const url = `/conversations/${conv.id}/messages/${mine.body.id}`;
    expect((await call('delete', url, a.token)).status).toBe(404);
    expect((await call('delete', url, fan.token)).status).toBe(200);
    const page = await messages(a.token, conv.id);
    expect(page.deletedIds).toContain(mine.body.id);
    expect(page.messages.map((m) => m.id)).not.toContain(mine.body.id);
    expect(await db.messageContent.count({ where: { text: 'ошибка' } })).toBe(
      0,
    );
  });
});

describe('платные сообщения', () => {
  async function paid() {
    const a = await author();
    const fan = await subscriber('fan', a);
    const conv = await openAs(a.token, { userId: fan.id });
    const photo = await uploadImage(a.token);
    const sent = await send(a.token, conv.id, {
      text: 'секретный рецепт',
      teaser: 'Рецепт плова',
      mediaIds: [photo],
      priceTiyin: 1_500_000,
    });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({
      locked: false,
      text: 'секретный рецепт',
    });
    return { a, fan, conv, photo, id: sent.body.id as string };
  }

  it('до оплаты видна только подпись, после оплаты открыто навсегда, автор получает доход', async () => {
    const { a, fan, conv, photo, id } = await paid();
    const before = await call(
      'get',
      `/conversations/${conv.id}/messages`,
      fan.token,
    );
    expect(before.body.messages[0]).toMatchObject({
      locked: true,
      text: '',
      media: [],
      teaser: 'Рецепт плова',
      mediaCount: { image: 1 },
      priceTiyin: 1_500_000,
    });
    const list = await call('get', '/conversations', fan.token);
    expect(list.body.items[0].last).toMatchObject({
      text: 'Рецепт плова',
      locked: true,
    });
    const offer = await call('get', `/messages/${id}/offer`, fan.token);
    expect(offer.body).toMatchObject({
      purchased: false,
      priceTiyin: 1_500_000,
    });
    for (const r of [before, list, offer])
      expect(JSON.stringify(r.body)).not.toContain('секретный');

    const paymentMethodId = await card(fan.token);
    // Два нажатия сразу: списание одно.
    const [x, y] = await Promise.all([
      call('post', `/messages/${id}/purchase`, fan.token, { paymentMethodId }),
      call('post', `/messages/${id}/purchase`, fan.token, { paymentMethodId }),
    ]);
    expect([x.status, y.status].sort()).toEqual([201, 409]);
    expect(await db.payment.count()).toBe(1);

    await expire(fan.id);
    const after = (await messages(fan.token, conv.id)).messages[0];
    expect(after).toMatchObject({
      locked: false,
      purchased: true,
      text: 'секретный рецепт',
    });
    expect(after.media[0].url).toBeTruthy();
    const e = (await call('get', '/creators/me/earnings', a.token)).body;
    expect(e.recent[0]).toMatchObject({
      kind: 'message_purchase',
      grossTiyin: 1_500_000,
      message: 'Рецепт плова',
    });
    // Купленное не удалить: ни сообщение, ни файл.
    expect(
      (
        await call(
          'delete',
          `/conversations/${conv.id}/messages/${id}`,
          a.token,
        )
      ).body.error,
    ).toBe('message_purchased');
    expect((await call('delete', `/media/${photo}`, a.token)).body.error).toBe(
      'media_in_message',
    );
  });

  it('отказ банка, чужое сообщение, цена от подписчика, чужой и повторный файл', async () => {
    const { a, fan, conv, photo, id } = await paid();
    const declined = await call('post', `/messages/${id}/purchase`, fan.token, {
      paymentMethodId: await card(fan.token, '8600123456780002'),
    });
    expect(declined.status).toBe(402);
    expect((await messages(fan.token, conv.id)).messages[0].locked).toBe(true);

    const other = await subscriber('other', a);
    expect(
      (
        await call('post', `/messages/${id}/purchase`, other.token, {
          paymentMethodId: await card(other.token),
        })
      ).status,
    ).toBe(404);
    expect(
      (await send(fan.token, conv.id, { text: 'x', priceTiyin: 1_000_000 }))
        .status,
    ).toBe(403);
    expect(
      (await send(a.token, conv.id, { mediaIds: [photo] })).body.error,
    ).toBe('invalid_media');
    // Файл сообщения нельзя забрать в пост: пост открыл бы его без оплаты.
    expect(
      (
        await call('post', '/posts', a.token, {
          title: 'x',
          body: 'x',
          mediaIds: [photo],
        })
      ).body.error,
    ).toBe('invalid_media');
  });
});

describe('рассылка', () => {
  it('приходит действующим подписчикам нужного тарифа, статистика и отзыв', async () => {
    const a = await author();
    const f1 = await subscriber('f1', a, 0);
    const f2 = await subscriber('f2', a, 1);
    const f3 = await subscriber('f3', a, 1);
    const gone = await subscriber('gone', a, 1);
    await expire(gone.id);
    expect(
      (await call('get', '/creators/me/subscribers?q=F', a.token)).body.items,
    ).toHaveLength(3);

    const vip = await call('post', '/creators/me/broadcasts', a.token, {
      text: 'тайна',
      teaser: 'Для VIP',
      priceTiyin: 500_000,
      minTierId: a.tiers[1],
    });
    expect(vip).toMatchObject({ status: 201, body: { sent: 2 } });
    expect((await call('get', '/conversations', f1.token)).body.items).toEqual(
      [],
    );
    // Рассылка не засоряет список автора, пока подписчик не ответит.
    expect(
      (await call('get', '/conversations?as=creator', a.token)).body.items,
    ).toEqual([]);

    const conv = (await call('get', '/conversations', f2.token)).body.items[0];
    const m = (await messages(f2.token, conv.id)).messages[0];
    expect(m).toMatchObject({ locked: true, broadcast: false });
    await call('post', `/messages/${m.id}/purchase`, f2.token, {
      paymentMethodId: await card(f2.token),
    });
    await call('post', `/conversations/${conv.id}/read`, f2.token, {
      messageId: m.id,
    });
    const list = await call('get', '/creators/me/broadcasts', a.token);
    expect(list.body.items[0]).toMatchObject({
      sent: 2,
      read: 1,
      purchased: 1,
      minLevel: 2,
    });

    // Отзыв: у купившего остаётся.
    const del = await call(
      'delete',
      `/creators/me/broadcasts/${vip.body.id}`,
      a.token,
    );
    expect(del.body).toEqual({ ok: true, kept: 1 });
    expect((await messages(f2.token, conv.id)).messages[0].text).toBe('тайна');
    const c3 = await openAs(f3.token, { creatorId: a.creatorId });
    expect((await messages(f3.token, c3.id)).messages).toEqual([]);
  });

  it('некому отправлять: 400 и ничего не создано', async () => {
    const a = await author();
    expect(
      (await call('post', '/creators/me/broadcasts', a.token, { text: 'x' }))
        .body.error,
    ).toBe('no_recipients');
    expect(await db.messageContent.count()).toBe(0);
  });
});

describe('пуши, жалобы, удаление аккаунта', () => {
  const device = (token: string, n: number) =>
    call('post', '/me/push-devices', token, {
      token: `ExponentPushToken[${n}]`,
      platform: 'ios',
    });
  const lastContent = () =>
    db.messageContent.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });

  it('пуш получателю без текста платного сообщения; mute и колокольчик', async () => {
    const a = await author();
    const fan = await subscriber('fan', a);
    const quiet = await subscriber('quiet', a);
    await device(a.token, 1);
    await device(fan.token, 2);
    await device(quiet.token, 3);
    const conv = await openAs(fan.token, { creatorId: a.creatorId });
    await send(fan.token, conv.id, { text: 'вопрос' });
    await notifications.sendMessage((await lastContent()).id);
    expect(push.sent).toMatchObject([
      {
        to: 'ExponentPushToken[1]',
        title: 'fan',
        body: 'вопрос',
        data: { type: 'message', conversationId: conv.id },
      },
    ]);

    push.sent = [];
    await db.subscription.updateMany({
      where: { subscriberId: quiet.id },
      data: { notify: false },
    });
    await call('post', '/creators/me/broadcasts', a.token, {
      text: 'секрет',
      priceTiyin: 500_000,
    });
    await notifications.sendMessage((await lastContent()).id);
    expect(push.sent.map((p) => [p.to, p.body])).toEqual([
      ['ExponentPushToken[2]', 'Закрытое сообщение'],
    ]);

    push.sent = [];
    await call('patch', `/conversations/${conv.id}`, fan.token, {
      muted: true,
    });
    await send(a.token, conv.id, { text: 'тихо' });
    await notifications.sendMessage((await lastContent()).id);
    expect(push.sent).toEqual([]);
  });

  it('жалоба только от получателя; админ видит и удаляет у всех', async () => {
    const a = await author();
    const fan = await subscriber('fan', a);
    const f2 = await subscriber('f2', a);
    const photo = await uploadImage(a.token);
    await call('post', '/creators/me/broadcasts', a.token, {
      text: 'плохое',
      mediaIds: [photo],
    });
    const conv = await openAs(fan.token, { creatorId: a.creatorId });
    const m = (await messages(fan.token, conv.id)).messages[0];
    const report = { messageId: m.id, reason: 'spam' };
    expect((await call('post', '/reports', a.token, report)).status).toBe(404);
    expect((await call('post', '/reports', f2.token, report)).status).toBe(404);
    const made = await call('post', '/reports', fan.token, report);
    expect(made.status).toBeLessThan(300);

    const admin = await register('root');
    await db.user.update({ where: { id: admin.id }, data: { role: 'admin' } });
    // Читать переписку админ не может, только то, на что пожаловались.
    expect(
      (await call('get', `/conversations/${conv.id}`, admin.token)).status,
    ).toBe(404);
    const reports = await call('get', '/admin/reports', admin.token);
    expect(reports.body.items[0].target).toMatchObject({
      type: 'message',
      text: 'плохое',
      userId: a.id,
      media: [{ kind: 'image' }],
    });
    await call('post', `/admin/reports/${made.body.id}/resolve`, admin.token, {
      action: 'delete_message',
    });
    expect((await messages(fan.token, conv.id)).messages).toEqual([]);
    const c2 = await openAs(f2.token, { creatorId: a.creatorId });
    expect((await messages(f2.token, c2.id)).messages).toEqual([]);
    expect(await db.media.count()).toBe(0);
  });

  it('удаление аккаунта убирает переписки с обеих сторон, платёж остаётся', async () => {
    const a = await author();
    const fan = await subscriber('fan', a);
    const conv = await openAs(a.token, { userId: fan.id });
    const m = await send(a.token, conv.id, { text: 'x', priceTiyin: 500_000 });
    await call('post', `/messages/${m.body.id}/purchase`, fan.token, {
      paymentMethodId: await card(fan.token),
    });
    await send(fan.token, conv.id, { text: 'личное' });
    const del = await call('delete', '/me', fan.token, {
      password: 'password123',
    });
    expect(del.status).toBe(200);
    expect(await db.conversation.count()).toBe(0);
    expect(await db.messageContent.count({ where: { text: 'личное' } })).toBe(
      0,
    );
    expect(await db.payment.count()).toBe(1);
    expect(await db.ledgerEntry.count()).toBe(1);
  });
});
