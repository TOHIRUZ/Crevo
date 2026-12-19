import { z } from 'zod';
import {
  MAX_EMBEDS_PER_POST,
  embedInputSchema,
  embedViewSchema,
} from './embed.js';
import { MAX_MEDIA_PER_POST, mediaViewSchema } from './media.js';
import { pollViewSchema } from './poll.js';

/**
 * Как показывать фото поста: gallery — листать вручную; slideshow — слайд-шоу, кадры
 * сменяются сами (с плавным приближением), а первое аудио поста играет фоном как музыка.
 */
export const imageLayoutSchema = z.enum(['gallery', 'slideshow']);
export type ImageLayout = z.infer<typeof imageLayoutSchema>;
export const SLIDE_INTERVAL_SEC = { min: 2, max: 30, default: 5 } as const;

export const postVisibilitySchema = z.enum([
  'public', // видят все, включая гостей
  'subscribers', // любая действующая подписка на автора
  'tier', // подписка уровня minTier или выше
]);
export type PostVisibility = z.infer<typeof postVisibilitySchema>;

/** Почему пост открыт или закрыт. Клиент по причине выбирает, что показать. */
export const accessReasonSchema = z.enum([
  'public',
  'owner',
  'admin',
  'subscribed',
  'login_required',
  'subscription_required',
  'higher_tier_required',
  'purchased',
]);
export type AccessReason = z.infer<typeof accessReasonSchema>;

/** Разовые платежи (донат, покупка поста): от 1 000 до 10 000 000 сум. */
export const MIN_ONE_OFF_TIYIN = 100_000;
export const MAX_ONE_OFF_TIYIN = 1_000_000_000;

/** Поля поста без значений по умолчанию: на них строится частичное изменение. */
const postFieldsBase = z.object({
  title: z.string().trim().min(1).max(200),
  /** Превью видно всем, даже без доступа. */
  teaser: z.string().max(1000),
  body: z.string().max(100_000),
  /** id загруженных файлов (POST /media/uploads) в порядке показа. */
  mediaIds: z.array(z.string()).max(MAX_MEDIA_PER_POST),
  /** Черновик видит только автор. */
  draft: z.boolean(),
  visibility: postVisibilitySchema,
  minTierId: z.string().nullish(),
  /** Отложенная публикация. По умолчанию сразу. */
  publishedAt: z.coerce.date(),
  /**
   * Цена разовой покупки поста в тийинах (сайт, Payme/Click); null = не продаётся.
   * Только у закрытых постов: купивший видит пост навсегда, без подписки.
   */
  priceTiyin: z
    .number()
    .int()
    .min(MIN_ONE_OFF_TIYIN)
    .max(MAX_ONE_OFF_TIYIN)
    .nullable(),
  /** Обложка (загруженная картинка): видна всем, даже без доступа к посту. null убирает. */
  coverMediaId: z.string().nullable(),
  /** Видео YouTube/Vimeo/Rutube и ссылки, в порядке показа. Заменяют прежний список целиком. */
  embeds: z.array(embedInputSchema).max(MAX_EMBEDS_PER_POST),
  imageLayout: imageLayoutSchema,
  /** Сколько секунд показывать кадр слайд-шоу. */
  slideSec: z
    .number()
    .int()
    .min(SLIDE_INTERVAL_SEC.min)
    .max(SLIDE_INTERVAL_SEC.max),
});

const postFields = postFieldsBase.extend({
  teaser: postFieldsBase.shape.teaser.default(''),
  mediaIds: postFieldsBase.shape.mediaIds.default([]),
  draft: postFieldsBase.shape.draft.default(false),
  visibility: postVisibilitySchema.default('subscribers'),
  publishedAt: postFieldsBase.shape.publishedAt.optional(),
  coverMediaId: postFieldsBase.shape.coverMediaId.optional(),
  priceTiyin: postFieldsBase.shape.priceTiyin.optional(),
  embeds: postFieldsBase.shape.embeds.default([]),
  imageLayout: imageLayoutSchema.default('gallery'),
  slideSec: postFieldsBase.shape.slideSec.default(SLIDE_INTERVAL_SEC.default),
});

/** Продавать можно только закрытый пост: открытый и так виден всем. */
export const priceRule = (p: {
  visibility?: PostVisibility;
  priceTiyin?: number | null;
}) => !p.priceTiyin || p.visibility !== 'public';
export const priceRuleError = {
  message: 'priceTiyin: открытый пост продавать нельзя',
  path: ['priceTiyin'],
};

const tierRule = (p: {
  visibility: PostVisibility;
  minTierId?: string | null;
}) => (p.visibility === 'tier') === Boolean(p.minTierId);
const tierRuleError = {
  message: 'minTierId обязателен для visibility=tier и запрещён для остальных',
  path: ['minTierId'],
};

export const createPostSchema = postFields
  .refine(tierRule, tierRuleError)
  .refine(priceRule, priceRuleError);
export type CreatePostInput = z.infer<typeof createPostSchema>;

/**
 * Частичное изменение: меняются только переданные поля (без значений по умолчанию,
 * иначе PATCH с одним заголовком сбрасывал бы превью и доступ).
 * Правило про minTierId API проверяет на итоговом посте.
 */
export const updatePostSchema = postFieldsBase.partial();
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
export const validatePostTierRule = tierRule;

/** Оценка поста: лайк или дизлайк. Один голос на пользователя. */
export const reactionValueSchema = z.enum(['like', 'dislike']);
export type ReactionValue = z.infer<typeof reactionValueSchema>;

/** PUT /posts/:id/reaction. null снимает оценку. */
export const setReactionSchema = z.object({
  value: reactionValueSchema.nullable(),
});
export type SetReactionInput = z.infer<typeof setReactionSchema>;

/** Счётчики под постом. Видны всем, даже у закрытого поста; myReaction у гостя null. */
export const postStatsSchema = z.object({
  likes: z.number(),
  dislikes: z.number(),
  comments: z.number(),
  myReaction: reactionValueSchema.nullable(),
  /** Просмотры: сколько разных людей открыли пост. */
  views: z.number(),
  /** Где зритель остановился в видео (null: не смотрел или гость). */
  myProgress: z
    .object({
      positionSec: z.number(),
      durationSec: z.number().nullable(),
      completed: z.boolean(),
    })
    .nullable(),
  /** Пост в списке «Смотреть позже» у зрителя. */
  inWatchLater: z.boolean(),
  /** Зритель купил этот пост. */
  purchased: z.boolean(),
});
export type PostStats = z.infer<typeof postStatsSchema>;

export const MAX_COMMENT_LENGTH = 2000;

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(MAX_COMMENT_LENGTH),
  /** Ответ на комментарий. Ответ на ответ попадает в ту же ветку (один уровень, как на YouTube). */
  parentId: z.string().min(1).optional(),
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

/** Комментарий в ответе API. */
export const commentViewSchema = z.object({
  id: z.string(),
  postId: z.string(),
  body: z.string(),
  createdAt: z.string(),
  author: z.object({
    id: z.string(),
    displayName: z.string(),
    /** Комментарий написал автор поста: клиент выделяет его. */
    isPostAuthor: z.boolean(),
  }),
  /** Зритель может удалить: свой комментарий или любой под своим постом. */
  canDelete: z.boolean(),
  /** null у комментария верхнего уровня, иначе id комментария, к которому ветка ответов. */
  parentId: z.string().nullable(),
  /** Сколько ответов в ветке (у ответов всегда 0). */
  replyCount: z.number(),
  likes: z.number(),
  likedByMe: z.boolean(),
  /** Автор поста лайкнул комментарий: клиент показывает отметку «нравится автору». */
  likedByPostAuthor: z.boolean(),
});
export type CommentView = z.infer<typeof commentViewSchema>;

export const setCommentLikeSchema = z.object({ liked: z.boolean() });
export type SetCommentLikeInput = z.infer<typeof setCommentLikeSchema>;

/** Ответ PUT /comments/:id/like. */
export type CommentLikeState = {
  likes: number;
  likedByMe: boolean;
  likedByPostAuthor: boolean;
};

/** Пост в ответе API. Закрытый пост приходит без body и media, но со счётчиком вложений. */
export const postViewSchema = z.object({
  id: z.string(),
  creatorId: z.string(),
  title: z.string(),
  teaser: z.string(),
  visibility: postVisibilitySchema,
  minTier: z
    .object({ id: z.string(), title: z.string(), level: z.number() })
    .nullable(),
  publishedAt: z.string(),
  locked: z.boolean(),
  accessReason: accessReasonSchema,
  body: z.string().nullable(),
  draft: z.boolean(),
  media: z.array(mediaViewSchema),
  /** Видео с YouTube/Vimeo/Rutube и ссылки. У закрытого поста пусто. */
  embeds: z.array(embedViewSchema),
  /**
   * Сколько чего в посте: видно и в закрытом посте («3 фото, 1 видео, 2 файла»).
   * embed: видео по ссылке (YouTube и др.), link: обычные ссылки.
   */
  mediaCount: z.object({
    image: z.number(),
    video: z.number(),
    audio: z.number(),
    file: z.number(),
    embed: z.number(),
    link: z.number(),
  }),
  imageLayout: imageLayoutSchema,
  slideSec: z.number(),
  /** Длина первого видео в секундах (видна и у закрытого поста, как на обложке). */
  videoDurationSec: z.number().nullable(),
  /** Цена разовой покупки (только для сайта; приложение цены не показывает). */
  priceTiyin: z.number().nullable(),
  /** Обложка от автора: приходит всем, и в закрытом посте тоже. */
  cover: mediaViewSchema.nullable(),
  stats: postStatsSchema,
  /** Опрос в посте («что снять дальше»). У закрытого поста null, но hasPoll показывает, что он есть. */
  poll: pollViewSchema.nullable(),
  hasPoll: z.boolean(),
});
export type PostView = z.infer<typeof postViewSchema>;

/** PUT /posts/:id/progress: плеер сообщает, где остановился зритель. */
export const watchProgressSchema = z.object({
  positionSec: z
    .number()
    .min(0)
    .max(24 * 60 * 60),
  durationSec: z
    .number()
    .positive()
    .max(24 * 60 * 60)
    .nullable()
    .optional(),
});
export type WatchProgressInput = z.infer<typeof watchProgressSchema>;

/** Разделы главной по типу поста. */
export const postKindFilterSchema = z.enum(['video', 'photo', 'audio', 'text']);
export type PostKindFilter = z.infer<typeof postKindFilterSchema>;

// Скачивание видео в приложение для просмотра без интернета

/** Ответ POST /posts/:id/download: ссылки на файлы видео поста и срок офлайн-доступа. */
export type PostDownload = {
  postId: string;
  /** Смотреть без интернета можно до этого момента; потом приложение проверит доступ заново. */
  offlineUntil: string;
  /** Ссылки на скачивание живут недолго: качать сразу. */
  items: {
    mediaId: string;
    url: string;
    durationSec: number | null;
    width: number | null;
    height: number | null;
  }[];
};

export const checkDownloadsSchema = z.object({
  postIds: z.array(z.string().min(1)).max(500),
});
export type CheckDownloadsInput = z.infer<typeof checkDownloadsSchema>;

/** Ответ POST /me/downloads/check: какие скачанные посты ещё можно смотреть. */
export type DownloadsCheck = {
  items: { postId: string; allowed: boolean; offlineUntil: string | null }[];
};

// Разовые платежи на сайте: донат автору и покупка поста. В приложении их нет (правила App Store).

export const donateSchema = z.object({
  paymentMethodId: z.string().min(1),
  amountTiyin: z.number().int().min(MIN_ONE_OFF_TIYIN).max(MAX_ONE_OFF_TIYIN),
  /** Сообщение автору, его видит только автор. */
  message: z.string().trim().max(300).optional(),
});
export type DonateInput = z.infer<typeof donateSchema>;

export const purchasePostSchema = z.object({
  paymentMethodId: z.string().min(1),
});
export type PurchasePostInput = z.infer<typeof purchasePostSchema>;
