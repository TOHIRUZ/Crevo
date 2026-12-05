import { createHash } from 'node:crypto';
import { CLICK_URL, ClickGateway, clickAuthHeader } from './click.gateway.js';

const cfg = {
  serviceId: '123',
  merchantUserId: '45',
  secretKey: 'sk',
  url: CLICK_URL,
};
const req = {
  paymentId: 'pay_1',
  amountTiyin: 3_000_050,
  token: 'ctok',
  description: 'd',
  createdAt: new Date('2026-12-05T10:00:00Z'),
};

type Reply = object | Error;
function mockFetch(replies: Reply[]) {
  const calls: { url: string; method: string; body: unknown; auth: string }[] =
    [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      calls.push({
        url,
        method: init.method ?? 'GET',
        body: init.body ? JSON.parse(init.body as string) : undefined,
        auth: (init.headers as Record<string, string>).Auth,
      });
      const r = replies.shift();
      if (r instanceof Error) return Promise.reject(r);
      return Promise.resolve(new Response(JSON.stringify(r)));
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('ClickGateway', () => {
  it('заголовок Auth: user_id:sha1(timestamp + secret):timestamp', () => {
    const ts = 1519051543;
    const digest = createHash('sha1').update(`${ts}sk`).digest('hex');
    expect(clickAuthHeader('45', 'sk', ts * 1000)).toBe(`45:${digest}:${ts}`);
  });

  it('привязка: card_token/request с постоянным токеном, затем verify', async () => {
    const calls = mockFetch([
      { error_code: 0, card_token: 'ct1', phone_number: '99890***12' },
      { error_code: 0, card_number: '860006******6311' },
    ]);
    const gw = new ClickGateway(cfg);
    expect(
      await gw.createCard({ number: '8600069195406311', expire: '0399' }),
    ).toEqual({ token: 'ct1', phoneMask: '99890***12' });
    expect(await gw.verifyCard('ct1', '123456')).toEqual({
      cardMask: '860006******6311',
    });
    expect(calls[0]).toMatchObject({
      url: `${CLICK_URL}/card_token/request`,
      method: 'POST',
      body: {
        service_id: 123,
        card_number: '8600069195406311',
        expire_date: '0399',
        temporary: 0,
      },
    });
    expect(calls[0].auth).toMatch(/^45:[0-9a-f]{40}:\d{10}$/);
    expect(calls[1].body).toEqual({
      service_id: 123,
      card_token: 'ct1',
      sms_code: 123456,
    });
  });

  it('ошибка Click превращается в GatewayError с error_note', async () => {
    mockFetch([{ error_code: -5017, error_note: 'Недостаточно средств' }]);
    await expect(
      new ClickGateway(cfg).verifyCard('ct1', '1'),
    ).rejects.toMatchObject({
      code: 'click_-5017',
      message: 'Недостаточно средств',
    });
  });

  it('списание: сумма в сумах, наш id в transaction_parameter', async () => {
    const calls = mockFetch([
      { error_code: 0, payment_id: 777, payment_status: 2 },
      { error_code: -5017, error_note: 'Недостаточно средств' },
      new Error('timeout'),
    ]);
    const gw = new ClickGateway(cfg);
    expect(await gw.charge(req)).toEqual({
      status: 'succeeded',
      providerPaymentId: '777',
    });
    expect(calls[0].body).toEqual({
      service_id: 123,
      card_token: 'ctok',
      amount: 30000.5,
      transaction_parameter: 'pay_1',
    });
    expect(await gw.charge(req)).toEqual({
      status: 'failed',
      error: 'click_-5017',
    });
    expect(await gw.charge(req)).toEqual({
      status: 'pending',
      providerPaymentId: null,
    });
  });

  it('сверка без payment_id ищет платёж по нашему id и дате', async () => {
    const calls = mockFetch([
      { error_code: 0, payment_id: 777 },
      { error_code: 0, payment_id: 777, payment_status: 2 },
    ]);
    expect(await new ClickGateway(cfg).check(req, null)).toEqual({
      status: 'succeeded',
      providerPaymentId: '777',
    });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      `GET ${CLICK_URL}/payment/status_by_mti/123/pay_1/2026-12-05`,
      `GET ${CLICK_URL}/payment/status/123/777`,
    ]);
  });
});
