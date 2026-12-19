import { z } from 'zod';

/**
 * image: фото, video: видео, audio: аудио (подкаст, музыка, голосовое),
 * file: любой файл для скачивания (PDF, архив, документ, пресет и т. п.).
 */
export const mediaKindSchema = z.enum(['image', 'video', 'audio', 'file']);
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
  audio: {
    maxBytes: 500 * 1024 * 1024,
    contentTypes: [
      'audio/mpeg',
      'audio/mp3',
      'audio/mp4',
      'audio/x-m4a',
      'audio/m4a',
      'audio/aac',
      'audio/wav',
      'audio/x-wav',
      'audio/wave',
      'audio/ogg',
      'audio/opus',
      'audio/webm',
      'audio/flac',
      'audio/x-flac',
    ],
  },
  /** Любой тип, кроме запрещённых ниже: файл всегда отдаётся на скачивание. */
  file: {
    maxBytes: 2 * 1024 * 1024 * 1024,
    contentTypes: [] as string[],
  },
} as const;

/**
 * Файлы, которые браузер может выполнить или открыть как страницу: такие не принимаем
 * даже как «файл для скачивания».
 */
export const BLOCKED_FILE_TYPES = [
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
  'application/x-msdownload',
  'application/x-msdos-program',
  'application/x-sh',
  'application/x-bat',
  'application/vnd.microsoft.portable-executable',
];
const BLOCKED_FILE_EXT =
  /\.(html?|xhtml|svg|js|mjs|exe|msi|bat|cmd|com|scr|sh|ps1|vbs|jar|apk)$/i;

/** Можно ли загрузить файл такого типа как вложение этого вида. */
export function isAllowedMediaType(
  kind: MediaKind,
  contentType: string,
  fileName = '',
) {
  if (kind === 'file') {
    return (
      !BLOCKED_FILE_TYPES.includes(contentType.toLowerCase()) &&
      !BLOCKED_FILE_EXT.test(fileName)
    );
  }
  return (MEDIA_LIMITS[kind].contentTypes as readonly string[]).includes(
    contentType,
  );
}

/**
 * Какого вида вложение получится из выбранного файла. Фото и видео неподходящих форматов
 * (HEIC, AVI) уходят обычным файлом. Пустой тип браузера заменяем на octet-stream.
 */
export function mediaKindForFile(
  contentType: string,
  fileName = '',
): { kind: MediaKind; contentType: string } {
  const type = contentType || 'application/octet-stream';
  for (const kind of ['image', 'video', 'audio'] as const) {
    if (isAllowedMediaType(kind, type)) return { kind, contentType: type };
  }
  // Некоторые системы не знают тип .m4a/.mp3/.flac: определяем по расширению.
  const ext = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase();
  const audioByExt: Record<string, string> = {
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    opus: 'audio/ogg',
    flac: 'audio/flac',
  };
  if (ext && audioByExt[ext] && !type.startsWith('video/'))
    return { kind: 'audio', contentType: audioByExt[ext] };
  return { kind: 'file', contentType: type };
}

/** Сколько файлов можно прикрепить к одному посту. */
export const MAX_MEDIA_PER_POST = 20;

export const createUploadSchema = z
  .object({
    kind: mediaKindSchema,
    contentType: z.string().min(1).max(100),
    sizeBytes: z.number().int().positive(),
    fileName: z.string().max(255).default(''),
    /** Длина аудио в секундах: её знает браузер, серверу файл не разобрать. */
    durationSec: z
      .number()
      .positive()
      .max(48 * 60 * 60)
      .optional(),
  })
  .superRefine((v, ctx) => {
    const limits = MEDIA_LIMITS[v.kind];
    if (!isAllowedMediaType(v.kind, v.contentType, v.fileName)) {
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
 * Аудио: url для плеера. Файл: url сразу скачивает файл с исходным именем.
 */
export const mediaViewSchema = z.object({
  id: z.string(),
  kind: mediaKindSchema,
  status: mediaStatusSchema,
  contentType: z.string(),
  fileName: z.string(),
  /** Размер в байтах: для списка файлов («PDF · 2,4 МБ»). */
  sizeBytes: z.number(),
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
