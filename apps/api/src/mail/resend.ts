// Клиент Resend: приём и отправка писем. Документация: https://resend.com/docs/api-reference
import { createHmac, timingSafeEqual } from 'node:crypto';

export const MAIL_PROVIDER = Symbol('MAIL_PROVIDER');

export interface InboundAttachment {
  id: string;
  filename: string | null;
  content_type: string;
  size?: number;
}

export interface InboundEmail {
  id: string;
  from: string;
  to: string[];
  cc: string[] | null;
  reply_to: string[] | null;
  subject: string | null;
  created_at: string;
  message_id: string | null;
  html: string | null;
  text: string | null;
  headers: Record<string, unknown> | null;
  authentication?: { dmarc?: string } | null;
  attachments: InboundAttachment[] | null;
}

export interface OutboundEmail {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  headers: Record<string, string>;
}

export interface MailProvider {
  getInbound(id: string): Promise<InboundEmail>;
  /** id последних полученных писем, новые сверху. */
  listInbound(limit: number): Promise<{ id: string }[]>;
  downloadAttachment(emailId: string, attachmentId: string): Promise<Buffer>;
  /** idempotencyKey: повтор с тем же ключом не отправит письмо второй раз. */
  send(mail: OutboundEmail, idempotencyKey: string): Promise<{ id: string }>;
  /** Находит или создаёт вебхук на этот адрес, возвращает секрет подписи. */
  ensureWebhook(endpoint: string): Promise<string>;
}

/** Resend ответил отказом: письмо точно не ушло, текст ошибки можно показать админу. */
export class MailRejectedError extends Error {}

/** Больше вложение не бывает: лимит письма в Resend 40 МБ. */
const MAX_ATTACHMENT_BYTES = 45 * 1024 * 1024;
const TIMEOUT_MS = 20_000;

export const WEBHOOK_EVENTS = [
  'email.received',
  'email.delivered',
  'email.bounced',
  'email.failed',
  'email.suppressed',
];

export class ResendProvider implements MailProvider {
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = 'https://api.resend.com',
  ) {}

  private async call<T>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        // Без User-Agent Resend отвечает 403.
        'User-Agent': 'crevo-api',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        message?: string;
      } | null;
      const message = `Resend ${res.status}: ${data?.message ?? res.statusText}`;
      // 409: письмо с этим ключом ещё отправляется, это не отказ.
      if (res.status >= 400 && res.status < 500 && res.status !== 409) {
        throw new MailRejectedError(message);
      }
      throw new Error(message);
    }
    return (await res.json()) as T;
  }

  getInbound(id: string) {
    return this.call<InboundEmail>(
      'GET',
      `/emails/receiving/${encodeURIComponent(id)}`,
    );
  }

  async listInbound(limit: number) {
    const res = await this.call<{ data: { id: string }[] }>(
      'GET',
      `/emails/receiving?limit=${limit}`,
    );
    return res.data;
  }

  async downloadAttachment(emailId: string, attachmentId: string) {
    const { download_url } = await this.call<{ download_url: string }>(
      'GET',
      `/emails/receiving/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(attachmentId)}`,
    );
    const res = await fetch(download_url, {
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Вложение: HTTP ${res.status}`);
    if (Number(res.headers.get('content-length')) > MAX_ATTACHMENT_BYTES) {
      throw new Error('Вложение слишком большое');
    }
    return Buffer.from(await res.arrayBuffer());
  }

  send(mail: OutboundEmail, idempotencyKey: string) {
    return this.call<{ id: string }>('POST', '/emails', mail, {
      'Idempotency-Key': idempotencyKey,
    });
  }

  async ensureWebhook(endpoint: string) {
    const { data } = await this.call<{
      data: { id: string; endpoint: string }[];
    }>('GET', '/webhooks?limit=100');
    const found = data.find((w) => w.endpoint === endpoint);
    const res = found
      ? await this.call<{ signing_secret: string }>(
          'GET',
          `/webhooks/${encodeURIComponent(found.id)}`,
        )
      : await this.call<{ signing_secret: string }>('POST', '/webhooks', {
          endpoint,
          events: WEBHOOK_EVENTS,
        });
    return res.signing_secret;
  }
}

/**
 * Подпись вебхука Resend (схема Svix): base64 от HMAC-SHA256 строки `${id}.${timestamp}.${тело}`,
 * ключ: base64 после префикса whsec_. В заголовке может быть несколько подписей через пробел.
 */
export function verifyResendWebhook(
  secret: string,
  rawBody: Buffer,
  headers: { id?: string; timestamp?: string; signature?: string },
  now = Date.now(),
) {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  // Защита от повтора старого запроса: не старше 5 минут.
  const t = Number(timestamp);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > 300) return false;
  const expected = createHmac(
    'sha256',
    Buffer.from(secret.replace(/^whsec_/, ''), 'base64'),
  )
    .update(`${id}.${timestamp}.`)
    .update(rawBody)
    .digest();
  return signature.split(' ').some((part) => {
    const [version, value] = part.split(',', 2);
    if (version !== 'v1' || !value) return false;
    const given = Buffer.from(value, 'base64');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
