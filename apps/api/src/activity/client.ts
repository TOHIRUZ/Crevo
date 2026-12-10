// С какого клиента пришёл запрос и откуда: для аналитики устройств и географии.
import type { Request } from 'express';

export const CLIENT_PLATFORMS = ['web', 'ios', 'android', 'tv', 'other'] as const;
export type ClientPlatform = (typeof CLIENT_PLATFORMS)[number];

/**
 * Платформу присылает сам клиент в заголовке X-Crevo-Client (сайт: web, приложение: ios/android,
 * телевизор: tv). Старые версии приложений заголовок не шлют: угадываем по User-Agent.
 */
export function clientFromHeaders(
  header: string | undefined,
  userAgent: string | undefined,
): ClientPlatform {
  const h = header?.trim().toLowerCase();
  if (h && (CLIENT_PLATFORMS as readonly string[]).includes(h))
    return h as ClientPlatform;
  const ua = (userAgent ?? '').toLowerCase();
  if (!ua) return 'other';
  if (/smart-?tv|tizen|web0s|webos|android tv|aft[a-z]|bravia|googletv/.test(ua))
    return 'tv';
  // Приложение Expo без заголовка: okhttp (Android) или CFNetwork/Darwin (iOS).
  if (ua.includes('okhttp')) return 'android';
  if (ua.includes('cfnetwork') || ua.includes('darwin')) return 'ios';
  if (ua.includes('mozilla')) return 'web';
  return 'other';
}

export function requestClient(req: Request): ClientPlatform {
  return clientFromHeaders(
    req.headers['x-crevo-client'] as string | undefined,
    req.headers['user-agent'],
  );
}

/** IP клиента: Railway (и Cloudflare, если включат прокси) кладут его в заголовки. */
export function requestIp(req: Request): string | null {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf) return cf.trim();
  const xff = req.headers['x-forwarded-for'];
  const first = (Array.isArray(xff) ? xff[0] : xff)?.split(',')[0]?.trim();
  if (first) return first;
  const real = req.headers['x-real-ip'];
  if (typeof real === 'string' && real) return real.trim();
  return req.socket?.remoteAddress ?? null;
}
