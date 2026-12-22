import { t } from './i18n';
import type { MediaView, PostView } from '@crevo/shared';
import { Platform } from 'react-native';
import { API_URL } from './config';

/** Клиент API Crevo. Те же адреса и ответы, что у сайта (apps/web/src/lib/api.ts). */

export type PublicUser = {
  id: string;
  email: string;
  displayName: string;
  role: 'subscriber' | 'creator' | 'admin';
  createdAt: string;
};
export type CreatorProfile = {
  id: string;
  handle: string;
  displayName: string;
  bio: string | null;
};
export type AuthResult = { token: string; user: PublicUser };
export type MeResult = {
  user: PublicUser;
  creatorProfile: CreatorProfile | null;
};

export type CreatorRef = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
};
export type SubscriptionStatus = 'active' | 'past_due' | 'canceled' | 'expired';

export type MySubscription = {
  id: string;
  status: SubscriptionStatus;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  tier: { id: string; title: string; priceMonthlyTiyin: number };
  creator: CreatorRef;
};

export type CreatorPage = {
  id: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  subscriberCount: number;
  /** Автор принимает личные сообщения от подписчиков. */
  acceptMessages: boolean;
  viewer: {
    isOwner: boolean;
    subscription: {
      id: string;
      status: SubscriptionStatus;
      currentPeriodEnd: string;
      tier: { id: string; title: string; level: number };
      notify: boolean;
    } | null;
  } | null;
};

export type FeedItem = PostView & { creator: CreatorRef };
export type Page<T> = { items: T[]; nextCursor: string | null };
export type { MediaView, PostView };

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const errorTexts: Record<string, string> = {
  email_taken: 'Этот email уже зарегистрирован. Попробуйте войти.',
  invalid_credentials: 'Неверный email или пароль.',
  account_blocked:
    'Аккаунт заблокирован администрацией Crevo. Если это ошибка, напишите в поддержку.',
  unauthorized: 'Сессия истекла. Войдите снова.',
  invalid_password: 'Неверный пароль.',
  balance_not_paid_out:
    'На балансе автора есть невыведенные деньги. Выведите их на карту в кабинете на сайте или дождитесь выплаты, потом удалите аккаунт.',
  not_found: 'Не найдено.',
  network: 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.',
  validation_failed: 'Проверьте введённые данные.',
  post_locked: 'Оценки и комментарии доступны тем, кому открыт пост.',
  download_preparing:
    'Видео готовится к скачиванию. Попробуйте через несколько минут.',
  download_failed:
    'Загрузка прервалась. Проверьте интернет и попробуйте ещё раз.',
  no_video: 'В этом посте нет видео.',
  chat_too_fast: 'Слишком часто. Подождите пару секунд.',
  live_not_running: 'Эфир сейчас не идёт.',
  subscription_required: 'Писать автору могут его подписчики.',
  messages_closed: 'Автор сейчас не принимает сообщения.',
  blocked: 'Собеседник ограничил переписку.',
  blocked_by_me: 'Вы заблокировали собеседника.',
  unavailable: 'Аккаунт собеседника недоступен.',
  messages_too_fast: 'Слишком много сообщений подряд. Подождите минуту.',
  message_purchased: 'Подписчик уже оплатил это сообщение, удалить его нельзя.',
};

export function errorText(err: unknown): string {
  if (err instanceof ApiRequestError) {
    return (
      (errorTexts[err.code] ? t(errorTexts[err.code]) : undefined) ??
      (err.status >= 500
        ? t('Ошибка на сервере. Попробуйте позже.')
        : err.message)
    );
  }
  return t('Что-то пошло не так. Попробуйте ещё раз.');
}

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

/** Токен держит AuthProvider; здесь только его копия для запросов. */
export function setApiToken(value: string | null) {
  token = value;
}
export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    // Платформа для аналитики (устройства в админке).
    'X-Crevo-Client': Platform.OS === 'ios' ? 'ios' : 'android',
  };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiRequestError(0, 'network', 'network');
  }
  const data = (await res.json().catch(() => null)) as {
    error?: string;
    message?: string;
  } | null;
  if (!res.ok) {
    const code =
      res.status === 401 && data?.error !== 'invalid_credentials'
        ? 'unauthorized'
        : (data?.error ?? 'http_error');
    if (code === 'unauthorized' && token) onUnauthorized?.();
    throw new ApiRequestError(
      res.status,
      code,
      data?.message ?? `HTTP ${res.status}`,
    );
  }
  return data as T;
}
