import { z } from 'zod';

/** Ответ GET /health: общий контракт для API, сайта и приложений. */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.string(),
  time: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
