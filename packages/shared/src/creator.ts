import { z } from 'zod';

/** Адрес страницы автора: crevo.uz/@handle. */
export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, '3–30 символов: латиница, цифры, _');

/** Что публикует автор: посты, курсы или всё вместе. Под это настроен его кабинет. */
export const studioModeSchema = z.enum(['content', 'courses', 'both']);
export type StudioMode = z.infer<typeof studioModeSchema>;

/** Сколько чего у автора: первые шаги в кабинете и материалы скрытых разделов. */
export type StudioSummary = {
  studioMode: StudioMode | null;
  tiers: number;
  posts: number;
  publishedPosts: number;
  lives: number;
  courses: number;
  publishedCourses: number;
  lessons: number;
  /** Домашние задания, которые ждут проверки. */
  homeworkToReview: number;
};

export const creatorProfileInputSchema = z.object({
  handle: handleSchema,
  displayName: z.string().trim().min(1).max(80),
  bio: z.string().max(2000).optional(),
  avatarUrl: z.string().url().optional(),
  coverUrl: z.string().url().optional(),
  studioMode: studioModeSchema.optional(),
});
export type CreatorProfileInput = z.infer<typeof creatorProfileInputSchema>;

export const updateCreatorProfileSchema = creatorProfileInputSchema.partial();
export type UpdateCreatorProfileInput = z.infer<
  typeof updateCreatorProfileSchema
>;
