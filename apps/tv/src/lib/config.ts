import { Platform } from 'react-native';

/**
 * Адрес API. В сборках EAS задаётся профилем (eas.json), для разработки: EXPO_PUBLIC_API_URL в корневом .env.
 * ТВ по умолчанию смотрит на боевой API.
 */
export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL || 'https://api.crevo.uz'
).replace(/\/$/, '');

/** Веб-сборка для телевизоров Samsung (Tizen) и LG (webOS): управление пультом через стрелки. */
export const IS_WEB = Platform.OS === 'web';
