import { PaymeGateway, PAYME_URLS } from './payme.gateway.js';

const cfg = {
  merchantId: 'm1',
  key: 'secret',
  url: PAYME_URLS.test,
  accountField: 'order_id',
};
const req = {
  paymentId: 'pay_1',
  amountTiyin: 3_000_000,
  token: 'tok',
  description: 'd',
  createdAt: new Date('2026-12-05T00:00:00Z'),
};

type Reply = object | Error;
function mockFetch(replies: Reply[]) {
  const calls: { method: string; params: unknown; auth: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as {
        method: string;
        params: unknown;
      };
      calls.push({
        method: body.method,
        params: body.params,
        auth: (init.headers as Record<string, string>)['X-Auth'],
      });
      const r = replies.shift();
      if (r instanceof Error) return Promise.reject(r);
      return Promise.resolve(new Response(JSON.stringify(r)));
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('PaymeGateway', () => {
  it('привязка: cards.create и get_verify_code с X-Auth без ключа', async () => {
    const calls = mockFetch([
      { result: { card: { token: 't1', recurrent: true, verify: false } } },
      { result: { sent: true, phone: '99890*****12', wait: 60000 } },
    ]);
    const res = await new PaymeGateway(cfg).createCard({
      number: '8600069195406311',
      expire: '0399',
    });
    expect(res).toEqual({ token: 't1', phoneMask: '99890*****12' });
    expect(calls.map((c) => [c.method, c.auth])).toEqual([
      ['cards.create', 'm1'],
      ['cards.get_verify_code', 'm1'],
    ]);
    expect(calls[0].params).toEqual({
      card: { number: '8600069195406311', expire: '0399' },
      save: true,
    });
  });

  it('карта без автосписаний отклоняется', async () => {
    mockFetch([
      { result: { card: { number: '860006******6311', recurrent: false } } },
    ]);
    await expect(
      new PaymeGateway(cfg).verifyCard('t1', '666666'),
    ).rejects.toMatchObject({ code: 'card_not_recurrent' });
  });

  it('ошибка Payme: код и русский текст', async () => {
    mockFetch([
      {
        error: {
          code: -31103,
          message: { ru: 'Неверный код', uz: 'x', en: 'y' },
        },
      },
    ]);
    await expect(
      new PaymeGateway(cfg).verifyCard('t1', '000000'),
    ).rejects.toMatchObject({ code: 'payme_-31103', message: 'Неверный код' });
  });

  it('списание: receipts.create + receipts.pay с ключом, state 4 = оплачено', async () => {
    const calls = mockFetch([
      { result: { receipt: { _id: 'r1', state: 0 } } },
      { result: { receipt: { _id: 'r1', state: 4 } } },
    ]);
    const res = await new PaymeGateway(cfg).charge(req);
    expect(res).toEqual({ status: 'succeeded', providerPaymentId: 'r1' });
    expect(calls[0]).toMatchObject({
      method: 'receipts.create',
      auth: 'm1:secret',
      params: { amount: 3_000_000, account: { order_id: 'pay_1' } },
    });
    expect(calls[1].params).toEqual({ id: 'r1', token: 'tok' });
  });

  it('отказ при оплате: failed; таймаут при оплате: pending с номером чека', async () => {
    mockFetch([
      { result: { receipt: { _id: 'r1', state: 0 } } },
      { error: { code: -31630, message: 'Недостаточно средств' } },
      { result: { receipt: { _id: 'r2', state: 0 } } },
      new Error('timeout'),
    ]);
    const gw = new PaymeGateway(cfg);
    expect(await gw.charge(req)).toEqual({
      status: 'failed',
      error: 'payme_-31630',
      providerPaymentId: 'r1',
    });
    expect(await gw.charge(req)).toEqual({
      status: 'pending',
      providerPaymentId: 'r2',
    });
  });

  it('сверка: 4 оплачен, 0 не оплачен, 50 отменён, остальное в процессе', async () => {
    mockFetch([
      { result: { state: 4 } },
      { result: { state: 0 } },
      { result: { state: 50 } },
      { result: { state: 2 } },
    ]);
    const gw = new PaymeGateway(cfg);
    expect((await gw.check(req, 'r1')).status).toBe('succeeded');
    expect(await gw.check(req, 'r1')).toMatchObject({
      status: 'failed',
      error: 'not_paid',
    });
    expect((await gw.check(req, 'r1')).status).toBe('failed');
    expect((await gw.check(req, 'r1')).status).toBe('pending');
  });
});
