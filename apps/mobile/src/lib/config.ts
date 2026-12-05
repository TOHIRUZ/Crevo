/**
 * Адрес API. Для разработки задаётся в корневом .env (EXPO_PUBLIC_API_URL),
 * в сборках через EAS: переменная окружения профиля сборки.
 * По умолчанию: тестовый сервер на Railway.
 */
export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://crevo-api.up.railway.app'
).replace(/\/$/, '');

/** Сайт, где зритель оформляет подписку (в приложении оплаты нет). */
export const WEB_URL = (
  process.env.EXPO_PUBLIC_WEB_URL || 'https://crevo.uz'
).replace(/\/$/, '');
