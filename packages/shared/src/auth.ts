import { z } from 'zod';

export const roleSchema = z.enum(['subscriber', 'creator', 'admin']);
export type Role = z.infer<typeof roleSchema>;

const email = z
  .string()
  .trim()
  .email()
  .transform((s) => s.toLowerCase());

export const registerSchema = z.object({
  email,
  password: z.string().min(8).max(200),
  displayName: z.string().trim().min(1).max(80),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({ email, password: z.string().min(1) });
export type LoginInput = z.infer<typeof loginSchema>;

/** Удаление аккаунта: пароль ещё раз, чтобы чужой телефон в руках не стёр аккаунт. */
export const deleteAccountSchema = z.object({ password: z.string().min(1) });
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

// Вход на телевизоре по коду с сайта

/** Алфавит кода для ТВ: без 0/O, 1/I/L, 5/S, 2/Z, чтобы код было легко прочитать с экрана и ввести. */
export const TV_CODE_ALPHABET = 'ABCDEFGHJKMNPQRTUVWXY346789';
export const TV_CODE_LENGTH = 8;

/** Код как его вводит человек (abcd efgh, ABCD-EFGH) -> ABCDEFGH. */
export function normalizeTvCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** ABCDEFGH -> ABCD-EFGH для показа на экране. */
export function formatTvCode(code: string): string {
  const c = normalizeTvCode(code);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export const tvApproveSchema = z.object({
  code: z
    .string()
    .transform(normalizeTvCode)
    .pipe(z.string().length(TV_CODE_LENGTH)),
});
export type TvApproveInput = z.infer<typeof tvApproveSchema>;

export const tvPollSchema = z.object({
  deviceCode: z.string().min(20).max(200),
});
export type TvPollInput = z.infer<typeof tvPollSchema>;

/** Ответ POST /auth/tv/start. */
export type TvLoginStart = {
  deviceCode: string;
  userCode: string;
  /** Куда идти зрителю: crevo.uz/tv. */
  verifyUrl: string;
  /** Та же ссылка с кодом, для QR-кода: код подставится сам. */
  verifyUrlComplete: string;
  expiresIn: number;
  /** Как часто ТВ опрашивает /auth/tv/poll, секунды. */
  interval: number;
};
