import { z } from 'zod';

export const mediaKindSchema = z.enum(['image', 'video']);
export type MediaKind = z.infer<typeof mediaKindSchema>;

/**
 * uploading: файл ещё не загружен клиентом.
 * processing: видео загружено, Mux его перекодирует (обычно меньше минуты).
 * ready: можно показывать. errored: загрузка или обработка не удалась.
 */
export const mediaStatusSchema = z.enum([
  'uploading',
  'processing',
  'ready',
  'errored',
]);
export type MediaStatus = z.infer<typeof mediaStatusSchema>;

/** ДОГАДКА: лимиты на файл. Поменять легко, клиенты берут их отсюда. */
export const MEDIA_LIMITS = {
  image: {
    maxBytes: 20 * 1024 * 1024,
    contentTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  },
  video: {
    maxBytes: 4 * 1024 * 1024 * 1024,
    contentTypes: [
      'video/mp4',
      'video/quicktime',
      'video/webm',
      'video/x-matroska',
    ],
  },
} as const;
/** Сколько файлов можно прикрепить к одному посту. */
export const MAX_MEDIA_PER_POST = 20;

export const createUploadSchema = z
  .object({
    kind: mediaKindSchema,
    contentType: z.string().min(1).max(100),
    sizeBytes: z.number().int().positive(),
    fileName: z.string().max(255).default(''),
  })
  .superRefine((v, ctx) => {
    const limits = MEDIA_LIMITS[v.kind];
    if (!(limits.contentTypes as readonly string[]).includes(v.contentType)) {
      ctx.addIssue({
        code: 'custom',
        path: ['contentType'],
        message: `Неподдерживаемый формат: ${v.contentType}`,
      });
    }
    if (v.sizeBytes > limits.maxBytes) {
      ctx.addIssue({
        code: 'custom',
        path: ['sizeBytes'],
        message: `Файл больше ${Math.round(limits.maxBytes / 1024 / 1024)} МБ`,
      });
    }
  });
export type CreateUploadInput = z.infer<typeof createUploadSchema>;

/**
 * Медиафайл в ответе API. Ссылки подписаны и живут до expiresAt,
 * поэтому их нельзя кешировать дольше и нельзя передать постороннему надолго.
 * Видео: если есть streamUrl (HLS), играем его, иначе url (файл целиком, тестовый режим без Mux).
 */
export const mediaViewSchema = z.object({
  id: z.string(),
  kind: mediaKindSchema,
  status: mediaStatusSchema,
  contentType: z.string(),
  fileName: z.string(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  durationSec: z.number().nullable(),
  url: z.string().nullable(),
  streamUrl: z.string().nullable(),
  posterUrl: z.string().nullable(),
  expiresAt: z.string().nullable(),
});
export type MediaView = z.infer<typeof mediaViewSchema>;

/** Ответ на создание загрузки: клиент отправляет файл PUT-запросом на upload.url. */
export const uploadTicketSchema = z.object({
  media: mediaViewSchema,
  upload: z.object({
    url: z.string(),
    method: z.literal('PUT'),
    headers: z.record(z.string(), z.string()),
  }),
});
export type UploadTicket = z.infer<typeof uploadTicketSchema>;
