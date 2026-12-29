import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import {
  type InboundEmail,
  MAIL_PROVIDER,
  MailRejectedError,
  type MailProvider,
  type OutboundEmail,
} from '../src/mail/resend.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { truncate } from './truncate.js';

const KEY = Buffer.from('resend-webhook-test-key');

class FakeMail implements MailProvider {
  inbox = new Map<string, InboundEmail>();
  sent: { mail: OutboundEmail; key: string }[] = [];
  failWith: Error | null = null;
  downloads = 0;

  getInbound(id: string) {
    const m = this.inbox.get(id);
    return m ? Promise.resolve(m) : Promise.reject(new Error('404'));
  }
  listInbound() {
    return Promise.resolve(
      [...this.inbox.keys()].reverse().map((id) => ({ id })),
    );
  }
  downloadAttachment() {
    this.downloads++;
    return Promise.resolve(Buffer.from('PDF-DATA'));
  }
  send(mail: OutboundEmail, key: string) {
    if (this.failWith) return Promise.reject(this.failWith);
    this.sent.push({ mail, key });
    return Promise.resolve({ id: `out-${this.sent.length}` });
  }
  ensureWebhook() {
    return Promise.resolve('unused');
  }
}

let app: INestApplication<App>;
let db: PrismaService;
let mail: FakeMail;
let admin: string;

beforeAll(async () => {
  process.env.RESEND_WEBHOOK_SECRET = `whsec_${KEY.toString('base64')}`;
  mail = new FakeMail();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MAIL_PROVIDER)
    .useValue(mail)
    .compile();
  app = moduleRef.createNestApplication({ rawBody: true });
  await app.init();
  db = app.get(PrismaService);
});
afterAll(async () => {
  delete process.env.RESEND_WEBHOOK_SECRET;
  await app.close();
});

beforeEach(async () => {
  await truncate(
    db,
    'TRUNCATE "MailThread", "MailDeleted", "AdminAction", "ActivityDay", "User" RESTART IDENTITY CASCADE',
  );
  mail.inbox.clear();
  mail.sent = [];
  mail.failWith = null;
  mail.downloads = 0;
  admin = await register('boss@crevo.uz');
  await db.user.update({
    where: { email: 'boss@crevo.uz' },
    data: { role: 'admin' },
  });
});

async function register(email: string): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/auth/register')
    .send({ email, password: 'password123', displayName: email.split('@')[0] });
  expect(res.status).toBe(201);
  return res.body.token;
}

async function call(
  method: 'get' | 'post' | 'patch' | 'delete',
  url: string,
  body?: object,
  token = admin,
) {
  const req = request(app.getHttpServer())
    [method](`/admin/mail${url}`)
    .set('Authorization', `Bearer ${token}`);
  const res = body ? await req.send(body) : await req;
  return { status: res.status, body: res.body };
}

function hook(event: object, signature?: string) {
  const body = JSON.stringify(event);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', KEY)
    .update(`msg_1.${ts}.${body}`)
    .digest('base64');
  return request(app.getHttpServer())
    .post('/webhooks/resend')
    .set('Content-Type', 'application/json')
    .set('svix-id', 'msg_1')
    .set('svix-timestamp', ts)
    .set('svix-signature', signature ?? `v1,${sig}`)
    .send(body);
}

function letter(id: string, over: Partial<InboundEmail> = {}) {
  mail.inbox.set(id, {
    id,
    from: 'anna@mail.uz',
    to: ['support@crevo.uz'],
    cc: [],
    reply_to: [],
    subject: 'Не приходит код',
    created_at: new Date().toISOString(),
    message_id: `<${id}@mail.uz>`,
    html: '<p>Здравствуйте!</p>',
    text: 'Здравствуйте!',
    headers: { from: 'Анна <anna@mail.uz>' },
    authentication: { dmarc: 'pass' },
    attachments: [],
    ...over,
  });
  return id;
}
const receive = (id: string) =>
  hook({ type: 'email.received', data: { email_id: id } }).expect(200);
const list = async (q = '') => (await call('get', `/threads${q}`)).body.items;

describe('почта поддержки', () => {
  it('только для админа, вебхук только с подписью', async () => {
    const fan = await register('fan@crevo.uz');
    expect((await call('get', '/threads', undefined, fan)).status).toBe(403);
    expect(
      (await request(app.getHttpServer()).get('/admin/mail/state')).status,
    ).toBe(401);
    letter('m1');
    const res = await hook(
      { type: 'email.received', data: { email_id: 'm1' } },
      'v1,AAAA',
    );
    expect(res.status).toBe(403);
    expect(await db.mailMessage.count()).toBe(0);
  });

  it('письмо приходит один раз, чтение снимает отметку', async () => {
    await register('anna@mail.uz');
    letter('m1', { text: null, html: '<p>Привет\0</p>' });
    await receive('m1');
    await receive('m1');
    const [t] = await list();
    expect(t).toMatchObject({
      contactEmail: 'anna@mail.uz',
      contactName: 'Анна',
      unread: true,
      preview: 'Привет',
      messages: 1,
    });
    expect((await call('get', '/state')).body).toEqual({
      address: 'support@crevo.uz',
      configured: true,
      webhook: true,
      unread: 1,
    });
    await call('patch', `/threads/${t.id}`, { unread: false });
    expect((await call('get', '/state')).body.unread).toBe(0);
    const { body } = await call('get', `/threads/${t.id}`);
    expect(body.user.displayName).toBe('anna');
    expect(body.messages[0].suspicious).toBe(false);
    expect(await list('?q=привет')).toHaveLength(1);
    expect(await list('?q=нет-такого')).toHaveLength(0);
  });

  it('ошибка Resend при загрузке письма возвращает 500, чтобы событие повторили', async () => {
    const res = await hook({
      type: 'email.received',
      data: { email_id: 'missing' },
    });
    expect(res.status).toBe(500);
  });

  it('ответ уходит с support@, а ответ на него попадает в ту же переписку', async () => {
    letter('m1');
    await receive('m1');
    const [t] = await list();
    const res = await call('post', `/threads/${t.id}/reply`, {
      text: 'Проверьте <спам>',
    });
    expect(res.status).toBe(201);
    expect(mail.sent[0].mail).toMatchObject({
      from: 'Crevo <support@crevo.uz>',
      to: 'anna@mail.uz',
      subject: 'Re: Не приходит код',
      text: 'Проверьте <спам>',
      headers: { 'In-Reply-To': '<m1@mail.uz>', References: '<m1@mail.uz>' },
    });
    expect(mail.sent[0].mail.html).toContain('&lt;спам&gt;');
    await hook({
      type: 'email.delivered',
      data: { email_id: 'out-1', message_id: '<out-1@ses>' },
    }).expect(200);
    await call('patch', `/threads/${t.id}`, { status: 'closed' });
    expect(await list()).toHaveLength(0);

    letter('m2', {
      subject: 'Другая тема',
      headers: { 'In-Reply-To': '<out-1@ses>' },
    });
    await receive('m2');
    const { body } = await call('get', `/threads/${t.id}`);
    expect(body.status).toBe('open');
    expect(body.messages.map((m: { status: string }) => m.status)).toEqual([
      'received',
      'delivered',
      'received',
    ]);
    expect(await db.adminAction.count({ where: { action: 'send_mail' } })).toBe(
      1,
    );
  });

  it('посторонний со ссылкой на чужое письмо не попадает в переписку', async () => {
    letter('m1');
    await receive('m1');
    letter('m2', {
      from: 'evil@x.uz',
      subject: 'Re: Не приходит код',
      headers: { References: '<m1@mail.uz>' },
      authentication: { dmarc: 'fail' },
    });
    await receive('m2');
    const threads = await list();
    expect(threads).toHaveLength(2);
    const evil = threads.find(
      (x: { contactEmail: string }) => x.contactEmail === 'evil@x.uz',
    );
    const { body } = await call('get', `/threads/${evil.id}`);
    expect(body.messages[0].suspicious).toBe(true);
  });

  it('Re: без заголовков находит переписку по теме, Reply-To получает ответ', async () => {
    letter('m1', { reply_to: ['Работа <work@x.uz>'] });
    await receive('m1');
    letter('m2', { subject: 'RE: не приходит код', reply_to: ['work@x.uz'] });
    await receive('m2');
    const [t] = await list();
    expect(t.messages).toBe(2);
    await call('post', `/threads/${t.id}/reply`, { text: 'Ок' });
    expect(mail.sent[0].mail.to).toBe('work@x.uz');
    await db.mailMessage.updateMany({
      where: { providerId: 'out-1' },
      data: { messageId: '<out-1@ses>' },
    });
    letter('m3', {
      from: 'work@x.uz',
      headers: { 'in-reply-to': '<out-1@ses>' },
    });
    await receive('m3');
    expect((await list())[0].messages).toBe(4);
  });

  it('неудачная отправка сохраняется и повторяется с тем же ключом', async () => {
    mail.failWith = new MailRejectedError('Resend 403: domain is not verified');
    const { body } = await call('post', '/threads', {
      to: 'Partner@X.uz',
      subject: 'Привет',
      text: 'Текст',
    });
    let t = (await call('get', `/threads/${body.id}`)).body;
    expect(t.messages[0]).toMatchObject({
      status: 'failed',
      error: 'Resend 403: domain is not verified',
      sentBy: 'boss',
    });
    mail.failWith = null;
    const id = t.messages[0].id;
    expect((await call('post', `/messages/${id}/retry`)).status).toBe(200);
    expect((await call('post', `/messages/${id}/retry`)).status).toBe(409);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].key).toBe(`crevo-mail-${id}`);
    expect(mail.sent[0].mail.to).toBe('partner@x.uz');

    await hook({
      type: 'email.bounced',
      data: { email_id: 'out-1', bounce: { message: 'No such user' } },
    }).expect(200);
    await hook({ type: 'email.delivered', data: { email_id: 'out-1' } }).expect(
      200,
    );
    t = (await call('get', `/threads/${body.id}`)).body;
    expect(t.unread).toBe(true);
    expect(t.messages[0]).toMatchObject({
      status: 'bounced',
      error: 'No such user',
    });
  });

  it('тема с переводом строки и пустой ответ не проходят', async () => {
    const bad = { to: 'a@x.uz', subject: 'a\r\nBcc: b@x.uz', text: 'x' };
    expect((await call('post', '/threads', bad)).status).toBe(400);
    expect(
      (await call('post', '/threads/x/reply', { text: '  ' })).status,
    ).toBe(400);
    expect((await call('post', '/threads/x/reply', { text: 'a' })).status).toBe(
      404,
    );
  });

  it('вложения копируются, удалённое не возвращается проверкой почты', async () => {
    letter('m1', {
      attachments: [
        { id: 'f1', filename: 'счёт.pdf', content_type: 'application/pdf' },
      ],
    });
    letter('m2', { subject: 'Второе' });
    expect((await call('post', '/sync')).body).toEqual({ added: 2, failed: 0 });
    expect((await call('post', '/sync')).body).toEqual({ added: 0, failed: 0 });
    await vi.waitFor(async () => {
      expect(
        await db.mailAttachment.count({ where: { storageKey: { not: null } } }),
      ).toBe(1);
    });
    const file = await db.mailAttachment.findFirstOrThrow();
    const { body } = await call('get', `/attachments/${file.id}`);
    const url = new URL(body.url);
    const dl = await request(app.getHttpServer()).get(
      url.pathname + url.search,
    );
    expect(dl.status).toBe(200);
    expect(dl.headers['content-disposition']).toContain('attachment');
    expect(dl.body.toString()).toBe('PDF-DATA');
    expect(mail.downloads).toBe(1);

    const t = (await list()).find(
      (x: { subject: string }) => x.subject === 'Не приходит код',
    );
    expect((await call('delete', `/threads/${t.id}`)).status).toBe(200);
    expect((await call('post', '/sync')).body.added).toBe(0);
    expect(
      (await request(app.getHttpServer()).get(url.pathname + url.search))
        .status,
    ).not.toBe(200);
  });
});
