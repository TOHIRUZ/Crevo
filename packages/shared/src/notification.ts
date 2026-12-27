import { z } from 'zod';

// Уведомления о новых постах: пуш в приложении.

export const pushPlatformSchema = z.enum(['ios', 'android', 'web']);
export type PushPlatform = z.infer<typeof pushPlatformSchema>;

/** Регистрация устройства для пушей: токен Expo Push. */
export const registerPushDeviceSchema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^(Exponent|Expo)PushToken\[[^\]]+\]$/, 'ожидается токен Expo Push'),
  platform: pushPlatformSchema,
  /** Язык приложения: на нём сервер пишет тексты пушей. */
  lang: z.enum(['ru', 'uz']).default('ru'),
});
export type RegisterPushDeviceInput = z.infer<typeof registerPushDeviceSchema>;

export const unregisterPushDeviceSchema = z.object({
  token: z.string().min(1),
});
export type UnregisterPushDeviceInput = z.infer<
  typeof unregisterPushDeviceSchema
>;

/** Общий выключатель пушей. */
export const updateNotificationSettingsSchema = z.object({ push: z.boolean() });
export type UpdateNotificationSettingsInput = z.infer<
  typeof updateNotificationSettingsSchema
>;

/** Колокольчик у подписки: присылать ли уведомления о постах этого автора. */
export const setCreatorNotifySchema = z.object({ enabled: z.boolean() });
export type SetCreatorNotifyInput = z.infer<typeof setCreatorNotifySchema>;

/** Ответ GET /me/notifications. */
export type NotificationSettings = {
  push: { enabled: boolean; devices: number };
  /** Авторы, на которых есть действующая подписка, и колокольчик для каждого. */
  creators: {
    creatorId: string;
    handle: string;
    displayName: string;
    avatarUrl: string | null;
    enabled: boolean;
  }[];
};

/** Что лежит в data пуша: приложение открывает пост по нажатию. */
export type PostPushData = { type: 'new_post'; postId: string };
/** Пуш об ответе на комментарий: приложение открывает пост с комментариями. */
export type ReplyPushData = {
  type: 'comment_reply';
  postId: string;
  commentId: string;
};
/** Пуш о проверке домашнего задания: приложение открывает урок. */
export type HomeworkPushData = {
  type: 'homework_reviewed';
  lessonId: string;
  status: 'accepted' | 'returned';
};
/** Пуш о самой подписке: приложение открывает список подписок или страницу автора. */
export type SubscriptionPushData = {
  type: 'subscription';
  open: 'subscriptions' | 'creator';
  handle: string;
};
