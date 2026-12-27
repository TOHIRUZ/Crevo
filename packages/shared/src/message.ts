import { z } from 'zod';
import { mediaViewSchema } from './media.js';
import { MAX_ONE_OFF_TIYIN, MIN_ONE_OFF_TIYIN } from './post.js';

// Личные сообщения: переписка автора с подписчиком, платные сообщения и рассылка подписчикам.

export const MAX_MESSAGE_TEXT = 4000;
export const MAX_MESSAGE_TEASER = 200;
export const MAX_MEDIA_PER_MESSAGE = 10;

/** Чем пользуется зритель в этой переписке: fan (пишет автору) или creator (пишет подписчику). */
export const conversationSideSchema = z.enum(['fan', 'creator']);
export type ConversationSide = z.infer<typeof conversationSideSchema>;

/** Подписчик начинает переписку с автором (creatorId), автор с подписчиком (userId). */
export const openConversationSchema = z
  .object({
    creatorId: z.string().min(1).optional(),
    userId: z.string().min(1).optional(),
  })
  .refine((v) => Boolean(v.creatorId) !== Boolean(v.userId), {
    message: 'Укажите что-то одно: creatorId или userId',
  });
export type OpenConversationInput = z.infer<typeof openConversationSchema>;

const messageFields = z.object({
  text: z.string().trim().max(MAX_MESSAGE_TEXT).default(''),
  /** Файлы, загруженные автором через /media/uploads. Подписчики пишут только текст. */
  mediaIds: z.array(z.string().min(1)).max(MAX_MEDIA_PER_MESSAGE).default([]),
  /** Цена открытия сообщения в тийинах (только у автора); null = обычное сообщение. */
  priceTiyin: z
    .number()
    .int()
    .min(MIN_ONE_OFF_TIYIN)
    .max(MAX_ONE_OFF_TIYIN)
    .nullable()
    .default(null),
  /** Подпись, которую видно до оплаты. */
  teaser: z.string().trim().max(MAX_MESSAGE_TEASER).default(''),
});
const notEmpty = (v: { text: string; mediaIds: string[] }) =>
  Boolean(v.text) || v.mediaIds.length > 0;
const notEmptyError = { message: 'Напишите текст или добавьте файл' };

export const sendMessageSchema = messageFields.refine(notEmpty, notEmptyError);
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const broadcastSchema = messageFields
  .extend({
    /** Только подписчикам с этим тарифом и выше; null = всем. */
    minTierId: z.string().min(1).nullable().default(null),
  })
  .refine(notEmpty, notEmptyError);
export type BroadcastInput = z.infer<typeof broadcastSchema>;

export const readConversationSchema = z.object({
  /** Последнее сообщение, которое увидел зритель. */
  messageId: z.string().min(1),
});
export type ReadConversationInput = z.infer<typeof readConversationSchema>;

export const updateConversationSchema = z.object({
  blocked: z.boolean().optional(),
  muted: z.boolean().optional(),
});
export type UpdateConversationInput = z.infer<typeof updateConversationSchema>;

export const messageSettingsSchema = z.object({
  /** Подписчики могут писать автору. */
  acceptMessages: z.boolean(),
});
export type MessageSettings = z.infer<typeof messageSettingsSchema>;

export const purchaseMessageSchema = z.object({
  paymentMethodId: z.string().min(1),
});
export type PurchaseMessageInput = z.infer<typeof purchaseMessageSchema>;

/** Сколько каких файлов в сообщении: видно и до оплаты. */
const mediaCountSchema = z.object({
  image: z.number(),
  video: z.number(),
  audio: z.number(),
  file: z.number(),
});

export const directMessageViewSchema = z.object({
  id: z.string(),
  /** Написал сам зритель. */
  mine: z.boolean(),
  createdAt: z.string(),
  /** Платное и ещё не оплачено: text пустой, media пустой, есть teaser и mediaCount. */
  locked: z.boolean(),
  text: z.string(),
  teaser: z.string(),
  media: z.array(mediaViewSchema),
  mediaCount: mediaCountSchema,
  /** null = обычное сообщение. В приложениях цену не показываем. */
  priceTiyin: z.number().nullable(),
  purchased: z.boolean(),
  /** Пришло рассылкой. Видит только автор. */
  broadcast: z.boolean(),
});
export type DirectMessageView = z.infer<typeof directMessageViewSchema>;

/** Почему зритель не может писать в эту переписку. */
export const writeBlockSchema = z.enum([
  'subscription_required', // подписка закончилась
  'messages_closed', // автор не принимает сообщения
  'blocked_by_me',
  'blocked', // заблокировал собеседник
  'unavailable', // аккаунт собеседника удалён или закрыт
]);
export type WriteBlock = z.infer<typeof writeBlockSchema>;

export const conversationViewSchema = z.object({
  id: z.string(),
  side: conversationSideSchema,
  peer: z.object({
    name: z.string(),
    avatarUrl: z.string().nullable(),
    /** Адрес страницы, если собеседник автор. */
    handle: z.string().nullable(),
    /** Тариф подписчика (видит автор); null = подписка закончилась. */
    tierTitle: z.string().nullable(),
  }),
  writeBlock: writeBlockSchema.nullable(),
  blockedByMe: z.boolean(),
  muted: z.boolean(),
  /** До какого момента собеседник прочитал. */
  peerReadAt: z.string().nullable(),
  unread: z.number(),
  last: z
    .object({
      mine: z.boolean(),
      /** У закрытого сообщения здесь подпись. */
      text: z.string(),
      locked: z.boolean(),
      mediaCount: mediaCountSchema,
      createdAt: z.string(),
    })
    .nullable(),
});
export type ConversationView = z.infer<typeof conversationViewSchema>;

export type ConversationPage = {
  items: ConversationView[];
  nextCursor: string | null;
};

/** Сообщения по порядку, старые сверху. */
export type MessagesPage = {
  messages: DirectMessageView[];
  /** Есть сообщения старше первого. */
  hasMore: boolean;
  /** Недавно удалённые: клиент убирает их с экрана. */
  deletedIds: string[];
  peerReadAt: string | null;
  writeBlock: WriteBlock | null;
};

/** Сколько переписок с непрочитанным: как подписчик и как автор. */
export type UnreadConversations = { fan: number; creator: number };

/** Платное сообщение на странице покупки. */
export type MessageOffer = {
  id: string;
  conversationId: string;
  teaser: string;
  mediaCount: z.infer<typeof mediaCountSchema>;
  priceTiyin: number;
  purchased: boolean;
  creator: {
    handle: string;
    displayName: string;
    avatarUrl: string | null;
  };
};

export type BroadcastView = {
  id: string;
  createdAt: string;
  text: string;
  teaser: string;
  mediaCount: z.infer<typeof mediaCountSchema>;
  priceTiyin: number | null;
  minLevel: number | null;
  sent: number;
  read: number;
  purchased: number;
};

export type SubscriberRow = {
  userId: string;
  name: string;
  avatarUrl: string | null;
  tierTitle: string;
};

/** Пуш о личном сообщении: приложение открывает переписку. */
export type MessagePushData = { type: 'message'; conversationId: string };

/**
 * Обновить открытую переписку свежей последней страницей: после оплаты закрытое сообщение
 * открывается, а у автора появляется «куплено». Остальные сообщения не трогаем, чтобы
 * у видео не менялась ссылка во время просмотра.
 * reset: старое показывать нельзя (между ним и страницей пропуск или в нём есть закрытое,
 * которое могли купить), остаётся только страница, раннее подгрузится заново.
 */
export function refreshMessages(
  prev: DirectMessageView[],
  page: DirectMessageView[],
): { messages: DirectMessageView[]; reset: boolean } {
  const shown = new Map(prev.map((m) => [m.id, m]));
  const fresh = new Set(page.map((m) => m.id));
  const rest = prev.filter((m) => !fresh.has(m.id));
  if (rest.length === prev.length || rest.some((m) => m.locked))
    return { messages: page, reset: true };
  return {
    messages: [
      ...rest,
      ...page.map((m) => {
        const old = shown.get(m.id);
        return old && old.locked === m.locked && old.purchased === m.purchased
          ? old
          : m;
      }),
    ],
    reset: false,
  };
}
