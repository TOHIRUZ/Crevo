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
