/** Сообщение Expo Push (https://docs.expo.dev/push-notifications/sending-notifications/). */
export type PushMessage = {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  sound?: 'default';
  channelId?: string;
};

/** Ответ на одно сообщение: ok или ошибка. DeviceNotRegistered: токен больше не действует. */
export type PushTicket =
  | { status: 'ok'; id?: string }
  | {
      status: 'error';
      message?: string;
      details?: { error?: string };
    };

export interface PushSender {
  /** Тикеты в том же порядке, что сообщения. */
  send(messages: PushMessage[]): Promise<PushTicket[]>;
}

export const PUSH_SENDER = Symbol('PUSH_SENDER');

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Expo принимает до 100 сообщений за запрос. */
const CHUNK = 100;

/**
 * Отправка через сервис Expo Push: он сам доставляет в APNs (iOS) и FCM (Android).
 * EXPO_ACCESS_TOKEN нужен, только если в проекте Expo включена «enhanced push security».
 */
export class ExpoPushSender implements PushSender {
  constructor(
    private readonly accessToken = process.env.EXPO_ACCESS_TOKEN?.trim() ||
      null,
  ) {}

  async send(messages: PushMessage[]): Promise<PushTicket[]> {
    const tickets: PushTicket[] = [];
    for (let i = 0; i < messages.length; i += CHUNK) {
      const chunk = messages.slice(i, i + CHUNK);
      try {
        const res = await fetch(EXPO_PUSH_URL, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            ...(this.accessToken
              ? { Authorization: `Bearer ${this.accessToken}` }
              : {}),
          },
          body: JSON.stringify(chunk),
          signal: AbortSignal.timeout(15_000),
        });
        const json = (await res.json().catch(() => null)) as {
          data?: PushTicket[];
        } | null;
        const data = Array.isArray(json?.data) ? json.data : [];
        for (let j = 0; j < chunk.length; j++) {
          tickets.push(
            data[j] ?? { status: 'error', message: `HTTP ${res.status}` },
          );
        }
      } catch (err) {
        for (const _ of chunk)
          tickets.push({ status: 'error', message: String(err) });
      }
    }
    return tickets;
  }
}
