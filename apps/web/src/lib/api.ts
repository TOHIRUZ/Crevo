'use client';

/** Клиент API ядра подписок для браузера. Токен входа хранится в localStorage. */

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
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
};

export type AuthResult = { token: string; user: PublicUser };
export type MeResult = { user: PublicUser; creatorProfile: CreatorProfile | null };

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
  invalid_media: 'Один из файлов недоступен или не загрузился. Уберите его из поста.',
  invalid_tier: 'Выбранный тариф не найден.',
  too_large: 'Файл слишком большой.',
  upload_failed: 'Не удалось загрузить файл. Попробуйте ещё раз.',
  creator_required: 'Сначала создайте страницу автора.',
  network: 'Не удалось связаться с сервером. Проверьте интернет и попробуйте ещё раз.',
};

export function errorText(err: unknown): string {
  if (err instanceof ApiRequestError) {
    return errorTexts[err.code] ?? (err.status >= 500 ? 'Ошибка на сервере. Попробуйте позже.' : err.message);
  }
  return 'Что-то пошло не так. Попробуйте ещё раз.';
}

export const getToken = () => (typeof window === 'undefined' ? null : window.localStorage.getItem(TOKEN_KEY));
export const setToken = (token: string) => window.localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => window.localStorage.removeItem(TOKEN_KEY);

export async function api<T>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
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
    });
  } catch {
    throw new ApiRequestError(0, 'network', 'network');
  }
  const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
  if (!res.ok) {
    const code = res.status === 401 && data?.error !== 'invalid_credentials' ? 'unauthorized' : (data?.error ?? 'http_error');
    if (code === 'unauthorized') clearToken();
    throw new ApiRequestError(res.status, code, data?.message ?? res.statusText);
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
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new ApiRequestError(xhr.status, 'upload_failed', 'Не удалось загрузить файл'));
    xhr.onerror = () => reject(new ApiRequestError(0, 'network', 'network'));
    xhr.send(file);
  });
}
