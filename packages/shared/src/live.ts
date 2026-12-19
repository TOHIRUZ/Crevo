import { z } from 'zod';
import { accessReasonSchema, postVisibilitySchema } from './post.js';

// Закрытые прямые эфиры: автор выходит в эфир из OBS или приложения для стриминга (RTMP),
// смотрят те, кому открыт доступ (те же правила, что у постов: всем, подписчикам, с тарифа).

/** scheduled: создан, ещё не начался; live: идёт; ended: закончился. */
export const liveStatusSchema = z.enum(['scheduled', 'live', 'ended']);
export type LiveStatus = z.infer<typeof liveStatusSchema>;

export const MAX_LIVE_TITLE = 120;
export const MAX_LIVE_DESCRIPTION = 2000;
export const MAX_LIVE_CHAT_MESSAGE = 300;

const liveFieldsBase = z.object({
  title: z.string().trim().min(1).max(MAX_LIVE_TITLE),
  description: z.string().trim().max(MAX_LIVE_DESCRIPTION),
  visibility: postVisibilitySchema,
  minTierId: z.string().nullish(),
  /** Когда автор планирует начать: для анонса. Эфир начинается, когда пошёл сигнал. */
  scheduledAt: z.coerce.date().nullish(),
  /** Сохранить запись эфира постом с теми же правилами доступа. */
  saveRecording: z.boolean(),
});

const tierRule = (p: { visibility?: string; minTierId?: string | null }) =>
  p.visibility === undefined ||
  (p.visibility === 'tier') === Boolean(p.minTierId);
const tierRuleError = {
  message: 'minTierId обязателен для visibility=tier и запрещён для остальных',
  path: ['minTierId'],
};

export const createLiveSchema = liveFieldsBase
  .extend({
    description: liveFieldsBase.shape.description.default(''),
    visibility: postVisibilitySchema.default('subscribers'),
    saveRecording: z.boolean().default(true),
  })
  .refine(tierRule, tierRuleError);
export type CreateLiveInput = z.infer<typeof createLiveSchema>;

/** Изменить можно до конца эфира. visibility и minTierId проверяются вместе на сервере. */
export const updateLiveSchema = liveFieldsBase.partial();
export type UpdateLiveInput = z.infer<typeof updateLiveSchema>;

export const liveChatInputSchema = z.object({
  body: z.string().trim().min(1).max(MAX_LIVE_CHAT_MESSAGE),
});
export type LiveChatInput = z.infer<typeof liveChatInputSchema>;

const playbackSchema = z.object({
  streamUrl: z.string(),
  posterUrl: z.string().nullable(),
  /** Ссылка подписана до этого момента: клиент перезапрашивает эфир раньше. */
  expiresAt: z.string(),
});

/** Эфир в ответе API. Закрытый эфир приходит без ссылки на поток. */
export const liveViewSchema = z.object({
  id: z.string(),
  creator: z.object({
    id: z.string(),
    handle: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
  }),
  title: z.string(),
  description: z.string(),
  visibility: postVisibilitySchema,
  minTier: z
    .object({ id: z.string(), title: z.string(), level: z.number() })
    .nullable(),
  status: liveStatusSchema,
  scheduledAt: z.string().nullable(),
  startedAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  saveRecording: z.boolean(),
  /** Пост с записью эфира, когда Mux её подготовил. */
  recordingPostId: z.string().nullable(),
  /** Сколько человек смотрят сейчас (были на странице эфира последнюю минуту). */
  viewers: z.number(),
  locked: z.boolean(),
  accessReason: accessReasonSchema,
  /** Только тем, у кого есть доступ, и только пока эфир идёт. */
  playback: playbackSchema.nullable(),
  /** Тестовый режим без ключей Mux: вместо сигнала автора показывается демо-видео. */
  testMode: z.boolean(),
});
export type LiveView = z.infer<typeof liveViewSchema>;

/** Куда автор отправляет сигнал. Видит только автор. */
export type LiveIngest = {
  /** Сервер для OBS и приложений (RTMPS). */
  serverUrl: string;
  /** Тот же сервер без шифрования (RTMP), если приложение не умеет RTMPS. */
  rtmpUrl: string;
  streamKey: string;
  testMode: boolean;
};

/** GET /creators/me/live/:id: эфир для студии автора. */
export type StudioLiveView = LiveView & { ingest: LiveIngest | null };

export type LiveChatMessage = {
  id: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  body: string;
  createdAt: string;
  /** Пишет сам автор эфира: клиенты выделяют сообщение. */
  isAuthor: boolean;
};

/** GET /live/:id/chat?after=: новые сообщения после id и сколько смотрят. */
export type LiveChatPage = {
  messages: LiveChatMessage[];
  /** Удалённые автором эфира сообщения: клиенты убирают их из списка. */
  deletedIds: string[];
  viewers: number;
  status: LiveStatus;
};

/** Пуш «автор начал эфир»: приложение открывает экран эфира. */
export type LivePushData = { type: 'live'; liveId: string };
