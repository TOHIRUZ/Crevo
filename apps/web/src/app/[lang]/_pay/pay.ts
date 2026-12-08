import { api, ApiRequestError, type PaymentResult } from '../../../lib/api';

const POLL_MS = 2000;
const POLL_TRIES = 15;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Отправить оплату и дождаться ответа банка. pending опрашиваем до 30 секунд;
 * null: банк ещё думает, итог будет виден в кабинете. Отказ банка бросает ApiRequestError 402.
 */
export async function payAndWait(
  url: string,
  body: object,
): Promise<PaymentResult | null> {
  let res = await api<PaymentResult>(url, { body, auth: true });
  for (let i = 0; res.payment?.status === 'pending'; i++) {
    if (i >= POLL_TRIES) return null;
    await sleep(POLL_MS);
    res = await api<PaymentResult>(`/payments/${res.payment.id}`, {
      auth: true,
    });
  }
  if (res.payment?.status === 'failed')
    throw new ApiRequestError(402, 'payment_failed', '');
  return res;
}
