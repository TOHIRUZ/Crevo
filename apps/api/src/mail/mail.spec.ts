import { createHmac } from 'node:crypto';
import {
  baseSubject,
  header,
  htmlToText,
  isReplySubject,
  messageIds,
  parseAddress,
  preview,
  textToHtml,
} from './parse.js';
import { verifyResendWebhook } from './resend.js';

describe('разбор писем', () => {
  it('имя и адрес отправителя', () => {
    expect(parseAddress('Анна <Anna@Mail.uz>')).toEqual({
      email: 'anna@mail.uz',
      name: 'Анна',
    });
    expect(parseAddress('"Иванов, Пётр" <p@x.uz>').name).toBe('Иванов, Пётр');
    expect(parseAddress(' p@x.uz ')).toEqual({ email: 'p@x.uz', name: null });
  });

  it('тема без Re: и id переписки', () => {
    expect(baseSubject('Re: RE: Fwd: Не  приходит код')).toBe(
      'Не приходит код',
    );
    expect(isReplySubject('Реклама: скидки')).toBe(false);
    expect(messageIds('<a@x>', '<a@x> <b@y>', undefined)).toEqual([
      '<a@x>',
      '<b@y>',
    ]);
    expect(header({ 'In-Reply-To': '<a@x>' }, 'in-reply-to')).toBe('<a@x>');
  });

  it('текст из HTML и превью без цитат', () => {
    expect(
      htmlToText('<style>p{}</style><p>Привет&nbsp;&lt;3</p><p>Как&#33;</p>'),
    ).toBe('Привет <3\nКак!');
    expect(preview('Спасибо!\n> старое\nПока')).toBe('Спасибо! Пока');
    expect(textToHtml('<b>&')).toContain('&lt;b&gt;&amp;');
  });
});

describe('подпись вебхука Resend', () => {
  const key = Buffer.from('0123456789abcdef0123');
  const secret = `whsec_${key.toString('base64')}`;
  const body = Buffer.from('{"type":"email.received"}');
  const now = 1_800_000_000_000;
  const timestamp = String(now / 1000);
  const sig = createHmac('sha256', key)
    .update(`msg_1.${timestamp}.${body.toString()}`)
    .digest('base64');
  const h = { id: 'msg_1', timestamp, signature: `v1,AAAA v1,${sig}` };

  it('принимает верную и отклоняет остальное', () => {
    expect(verifyResendWebhook(secret, body, h, now)).toBe(true);
    expect(verifyResendWebhook(secret, Buffer.from('{}'), h, now)).toBe(false);
    expect(verifyResendWebhook(secret, body, h, now + 600_000)).toBe(false);
    expect(verifyResendWebhook(secret, body, { ...h, id: 'x' }, now)).toBe(
      false,
    );
    expect(verifyResendWebhook(secret, body, {}, now)).toBe(false);
  });
});
