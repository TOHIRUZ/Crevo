// Деньги автора: комиссия платформы и защитный срок. Чистые функции, без БД.
import { DAY_MS } from './access.js';

export interface EarningsConfig {
  /** Комиссия платформы в сотых долях процента: 1000 = 10%. */
  feeBps: number;
  /** Через сколько дней после оплаты доход можно вывести. */
  holdDays: number;
  /** Минимальная сумма выплаты, тийины. */
  minPayoutTiyin: number;
}

export const EARNINGS_CONFIG = Symbol('EARNINGS_CONFIG');

type Env = Record<string, string | undefined>;

function intFromEnv(env: Env, name: string, fallback: number, max: number) {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > max)
    throw new Error(`${name}: ожидается целое число от 0 до ${max}`);
  return n;
}

/**
 * ДОГАДКИ (не утверждены): комиссия 10% (как на сайте), доход доступен через 7 дней,
 * минимальная выплата 50 000 сум.
 */
export function earningsConfigFromEnv(env: Env = process.env): EarningsConfig {
  return {
    feeBps: intFromEnv(env, 'PLATFORM_FEE_BPS', 1000, 10_000),
    holdDays: intFromEnv(env, 'PAYOUT_HOLD_DAYS', 7, 365),
    minPayoutTiyin: intFromEnv(env, 'PAYOUT_MIN_TIYIN', 5_000_000, 1e12),
  };
}

/** Делит платёж подписчика: комиссия округляется до тийина, остальное автору. */
export function splitPayment(grossTiyin: number, feeBps: number) {
  const feeTiyin = Math.round((grossTiyin * feeBps) / 10_000);
  return { grossTiyin, feeTiyin, netTiyin: grossTiyin - feeTiyin };
}

export function availableAt(paidAt: Date, holdDays: number) {
  return new Date(paidAt.getTime() + holdDays * DAY_MS);
}

/** 8600 **** **** 1234 */
export function maskCard(number: string) {
  const n = number.replace(/\D/g, '');
  return `${n.slice(0, 4)} **** **** ${n.slice(-4)}`;
}
