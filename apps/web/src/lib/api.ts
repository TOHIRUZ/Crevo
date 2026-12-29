'use client';

import type { StudioMode } from '@crevo/shared';
import { t, intlLocale } from './i18n';
/** Клиент API ядра подписок для браузера. Токен входа хранится в localStorage. */

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
).replace(/\/$/, '');
const TOKEN_KEY = 'crevo.token';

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
  /** null: автор ещё не выбирал, что публикует. */
  studioMode: StudioMode | null;
};

export type AuthResult = { token: string; user: PublicUser };
export type MeResult = {
  user: PublicUser;
  creatorProfile: CreatorProfile | null;
};

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Понятные людям тексты для машинных кодов ошибок API. */
const errorTexts: Record<string, string> = {
  email_taken: 'Этот email уже зарегистрирован. Попробуйте войти.',
  invalid_credentials: 'Неверный email или пароль.',
  already_creator: 'У вас уже есть страница автора.',
  already_exists: 'Такой адрес страницы уже занят. Выберите другой.',
  unauthorized: 'Сессия истекла. Войдите снова.',
  invalid_password: 'Неверный пароль.',
  balance_not_paid_out:
    'На балансе есть невыведенные деньги. Выведите их на карту (или дождитесь выплаты), потом удалите аккаунт.',
  chat_too_fast: 'Слишком часто. Подождите пару секунд.',
  live_not_running: 'Эфир сейчас не идёт.',
  live_in_progress: 'Сначала завершите эфир.',
  live_ended: 'Эфир уже закончился.',
  live_not_scheduled: 'Эфир уже начался или закончился.',
  invalid_media:
    'Один из файлов недоступен или не загрузился. Уберите его из поста.',
  media_in_message: 'Файл отправлен в сообщении: удалите само сообщение.',
  subscription_required: 'Писать автору могут его подписчики.',
  messages_closed: 'Автор сейчас не принимает сообщения.',
  blocked: 'Собеседник ограничил переписку.',
  blocked_by_me: 'Вы заблокировали собеседника.',
  unavailable: 'Аккаунт собеседника недоступен.',
  messages_too_fast: 'Слишком много сообщений подряд. Подождите минуту.',
  message_purchased: 'Подписчик уже оплатил это сообщение, удалить его нельзя.',
  cannot_message_self: 'Нельзя написать самому себе.',
  no_recipients: 'Отправлять некому: нет подходящих подписчиков.',
  too_many_broadcasts: 'Сегодня уже отправлено 10 рассылок. Попробуйте завтра.',
  invalid_tier: 'Выбранный тариф не найден.',
  too_large: 'Файл слишком большой.',
  upload_failed: 'Не удалось загрузить файл. Попробуйте ещё раз.',
  creator_required: 'Сначала создайте страницу автора.',
  network:
    'Не удалось связаться с сервером. Проверьте интернет и попробуйте ещё раз.',
  payment_failed:
    'Оплата не прошла: банк отклонил списание. Проверьте баланс карты или выберите другую.',
  payment_in_progress:
    'Предыдущая оплата ещё обрабатывается. Подождите минуту и обновите страницу.',
  already_subscribed: 'Вы уже подписаны на этот тариф.',
  promo_invalid: 'Такого промокода нет или автор его отключил.',
  promo_expired: 'Срок действия промокода закончился.',
  promo_exhausted: 'Промокод уже использовали максимальное число раз.',
  promo_used: 'Вы уже воспользовались этим промокодом.',
  promo_wrong_tier: 'Промокод действует на другой тариф этого автора.',
  winback_unavailable:
    'Скидка на возвращение больше не действует. Обновите страницу, чтобы увидеть текущую цену.',
  nothing_to_retry: 'Подписка уже оплачена или закончилась. Обновите страницу.',
  promo_code_taken: 'Такой промокод у вас уже есть.',
  cannot_donate_to_self: 'Нельзя поддержать самого себя.',
  not_for_sale: 'Это не продаётся.',
  already_has_access: 'Это уже открыто вам.',
  subscription_canceled_use_resume:
    'Подписка отменена, но ещё действует. Возобновите её в кабинете.',
  cannot_subscribe_to_self: 'Нельзя подписаться на собственную страницу.',
  card_not_verified: 'Карта не подтверждена кодом из SMS.',
  provider_unavailable:
    'Платёжная система сейчас не отвечает. Попробуйте через несколько минут.',
  provider_not_configured: 'Этот способ оплаты пока не подключён.',
  not_a_creator:
    'Доходы и выплаты доступны авторам. Сначала создайте страницу автора.',
  unsupported_card: 'Выплаты возможны только на карты Uzcard и Humo.',
  card_not_found:
    'Карта не найдена или не принимает переводы. Проверьте номер.',
  too_many_attempts: 'Слишком много попыток. Попробуйте позже.',
  insufficient_balance: 'На балансе недостаточно денег, доступных к выводу.',
  payout_in_progress:
    'У вас уже есть заявка на выплату. Дождитесь её или отмените.',
  payout_not_cancelable: 'Заявку уже обрабатывают, отменить её нельзя.',
  payout_not_requested: 'Заявку уже обработали. Обновите страницу.',
  payouts_not_configured: 'Выплаты пока не подключены.',
  admin_only: 'Раздел только для администраторов.',
  account_blocked:
    'Аккаунт заблокирован администрацией Crevo. Если это ошибка, напишите в поддержку.',
  cannot_block_self: 'Нельзя заблокировать самого себя.',
  cannot_block_admin: 'Администратора заблокировать нельзя.',
  already_blocked: 'Пользователь уже заблокирован.',
  not_blocked: 'Пользователь не заблокирован.',
  report_already_resolved: 'Жалобу уже разобрали. Обновите страницу.',
  wrong_action: 'Это действие не подходит к жалобе.',
  mail_not_configured:
    'Почта ещё не подключена: на сервере нет ключа Resend.',
  mail_provider_error:
    'Почтовый сервис не ответил. Попробуйте через минуту.',
  mail_attachment_failed: 'Не удалось скачать вложение. Попробуйте позже.',
  mail_not_retryable: 'Письмо уже отправляется. Обновите страницу.',
  post_locked:
    'Оценки и комментарии доступны подписчикам, которым открыт пост.',
  not_found: 'Не найдено. Возможно, это уже удалили.',
  resend_not_supported:
    'Click не отправляет код повторно. Введите данные карты ещё раз.',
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

export const getToken = () =>
  typeof window === 'undefined' ? null : window.localStorage.getItem(TOKEN_KEY);
export const setToken = (token: string) =>
  window.localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => window.localStorage.removeItem(TOKEN_KEY);

export async function api<T>(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    auth?: boolean;
    keepalive?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  // Платформа для аналитики. Только на запросах, которые и так идут с preflight (вход, запись):
  // открытые GET гостей остаются «простыми» запросами без лишнего OPTIONS.
  if (init.auth || init.body !== undefined) headers['X-Crevo-Client'] = 'web';
  if (init.auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      // Запрос доживает до конца, даже если вкладку закрывают (позиция просмотра).
      keepalive: init.keepalive,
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
    if (code === 'unauthorized') clearToken();
    throw new ApiRequestError(
      res.status,
      code,
      data?.message ?? res.statusText,
    );
  }
  return data as T;
}

/** Загрузка файла на подписанную ссылку с прогрессом (fetch не умеет прогресс отправки). */
export function putFile(
  url: string,
  file: Blob,
  headers: Record<string, string>,
  onProgress: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) =>
      e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(
            new ApiRequestError(
              xhr.status,
              'upload_failed',
              'Не удалось загрузить файл',
            ),
          );
    xhr.onerror = () => reject(new ApiRequestError(0, 'network', 'network'));
    xhr.send(file);
  });
}

// Оплата и подписки

export type CardProvider = 'payme' | 'click';
export type ProviderInfo = { provider: CardProvider; live: boolean };

export type PaymentMethod = {
  id: string;
  provider: CardProvider;
  cardMask: string | null;
  phoneMask: string | null;
  verified: boolean;
  createdAt: string;
};

export type PublicTier = {
  id: string;
  title: string;
  description: string;
  priceMonthlyTiyin: number;
  level: number;
  trialDays: number;
  creator: {
    id: string;
    handle: string;
    displayName: string;
    avatarUrl: string | null;
  };
};

export type Subscription = {
  id: string;
  status: 'active' | 'past_due' | 'canceled' | 'expired';
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  provider: CardProvider | 'app_store' | 'google_play' | null;
  paymentMethodId: string | null;
  tier: { id: string; title: string; priceMonthlyTiyin: number };
};

export type MySubscription = Subscription & {
  /** Сколько спишем при следующем продлении, с учётом промокода. */
  renewalTiyin: number;
  tier: { isArchived: boolean };
  creator: {
    id: string;
    handle: string;
    displayName: string;
    avatarUrl: string | null;
  };
  paymentMethod: {
    id: string;
    provider: CardProvider;
    cardMask: string | null;
    removedAt: string | null;
  } | null;
};

export type Payment = {
  id: string;
  kind: 'initial' | 'renewal';
  status: 'pending' | 'succeeded' | 'failed';
  amountTiyin: number;
  provider: CardProvider | null;
  error: string | null;
  subscriptionId: string | null;
  createdAt: string;
};

/** payment = null: подписка с пробным периодом оформлена без списания. */
export type PaymentResult = {
  payment: Payment | null;
  subscription: Subscription | null;
};

export const providerNames: Record<CardProvider, string> = {
  payme: 'Payme',
  click: 'Click',
};

/** 3 000 000 тийинов -> «30 000 сум». */
export function formatSum(tiyin: number): string {
  return t(
    '{0} сум',
    new Intl.NumberFormat(intlLocale())
      .format(tiyin / 100)
      .replace(/\u00a0/g, ' '),
  );
}

// Страница автора и лента

export type CreatorTier = {
  id: string;
  title: string;
  description: string;
  priceMonthlyTiyin: number;
  level: number;
  /** Пробный период для новых подписчиков, дней (0 = нет). */
  trialDays: number;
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
  tiers: CreatorTier[];
  /** null для гостя. */
  viewer: {
    isOwner: boolean;
    subscription: {
      id: string;
      status: Subscription['status'];
      currentPeriodEnd: string;
      tier: { id: string; title: string; level: number };
    } | null;
  } | null;
};

export type CreatorRef = {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
};

/** Адрес страницы автора. */
export const creatorPath = (handle: string) => `/@${handle}`;
