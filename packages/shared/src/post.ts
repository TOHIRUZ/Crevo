import { z } from 'zod';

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
]);
export type AccessReason = z.infer<typeof accessReasonSchema>;

const postFields = z.object({
  title: z.string().trim().min(1).max(200),
  /** Превью видно всем, даже без доступа. */
  teaser: z.string().max(1000).default(''),
  body: z.string().max(100_000),
  mediaUrls: z.array(z.string().url()).max(50).default([]),
  visibility: postVisibilitySchema.default('subscribers'),
  minTierId: z.string().nullish(),
  /** Отложенная публикация. По умолчанию сразу. */
  publishedAt: z.coerce.date().optional(),
});

const tierRule = (p: {
  visibility: PostVisibility;
  minTierId?: string | null;
}) => (p.visibility === 'tier') === Boolean(p.minTierId);
const tierRuleError = {
  message: 'minTierId обязателен для visibility=tier и запрещён для остальных',
  path: ['minTierId'],
};

export const createPostSchema = postFields.refine(tierRule, tierRuleError);
export type CreatePostInput = z.infer<typeof createPostSchema>;

/** Частичное изменение; правило про minTierId API проверяет на итоговом посте. */
export const updatePostSchema = postFields.partial();
export type UpdatePostInput = z.infer<typeof updatePostSchema>;
export const validatePostTierRule = tierRule;

/** Пост в ответе API. Закрытый пост приходит без body и mediaUrls. */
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
  mediaUrls: z.array(z.string()),
});
export type PostView = z.infer<typeof postViewSchema>;
