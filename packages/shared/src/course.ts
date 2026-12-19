import { z } from 'zod';
import { MAX_MEDIA_PER_POST, mediaViewSchema } from './media.js';
import {
  MAX_ONE_OFF_TIYIN,
  MIN_ONE_OFF_TIYIN,
  accessReasonSchema,
} from './post.js';

// Онлайн-курсы: курс → модули → уроки. Покупка курса только на сайте (Payme/Click).

/**
 * Кому открыт курс.
 * free: всем, даже гостям. paid: только купившим.
 * subscribers / tier: подписчикам автора (tier: уровня minTier и выше); при цене курс можно и купить.
 */
export const courseAccessSchema = z.enum([
  'free',
  'paid',
  'subscribers',
  'tier',
]);
export type CourseAccess = z.infer<typeof courseAccessSchema>;

/** Почему курс или урок открыт или закрыт. preview: пробный урок, открыт всем. */
export const courseAccessReasonSchema = z.enum([
  ...accessReasonSchema.options,
  'purchase_required',
  'preview',
]);
export type CourseAccessReason = z.infer<typeof courseAccessReasonSchema>;

export const MAX_COURSE_MODULES = 50;
export const MAX_COURSE_LESSONS = 300;

const courseFieldsBase = z.object({
  title: z.string().trim().min(1).max(200),
  /** Описание видно всем: что внутри курса, для кого он. */
  description: z.string().max(10_000),
  access: courseAccessSchema,
  minTierId: z.string().nullish(),
  /** Цена покупки навсегда в тийинах (сайт, Payme/Click); null = не продаётся. */
  priceTiyin: z
    .number()
    .int()
    .min(MIN_ONE_OFF_TIYIN)
    .max(MAX_ONE_OFF_TIYIN)
    .nullable(),
  /** Обложка (загруженная картинка). null убирает. */
  coverMediaId: z.string().nullable(),
  /** Черновик видит только автор. Опубликовать можно курс, в котором есть хотя бы один урок. */
  draft: z.boolean(),
});

/**
 * Правила доступа и цены на итоговом курсе:
 * paid требует цену, free запрещает её, tier требует тариф, остальные запрещают тариф.
 */
export function courseRuleError(c: {
  access: CourseAccess;
  minTierId?: string | null;
  priceTiyin?: number | null;
}): string | null {
  if (c.access === 'paid' && !c.priceTiyin)
    return 'priceTiyin: укажите цену платного курса';
  if (c.access === 'free' && c.priceTiyin)
    return 'priceTiyin: бесплатный курс продавать нельзя';
  if ((c.access === 'tier') !== Boolean(c.minTierId))
    return 'minTierId обязателен для access=tier и запрещён для остальных';
  return null;
}

export const createCourseSchema = courseFieldsBase
  .extend({
    description: courseFieldsBase.shape.description.default(''),
    access: courseAccessSchema.default('paid'),
    priceTiyin: courseFieldsBase.shape.priceTiyin.optional(),
    coverMediaId: courseFieldsBase.shape.coverMediaId.optional(),
    draft: z.literal(true).default(true),
  })
  .superRefine((c, ctx) => {
    const err = courseRuleError(c);
    if (err) ctx.addIssue({ code: 'custom', message: err });
  });
export type CreateCourseInput = z.infer<typeof createCourseSchema>;

/** Частичное изменение; правила доступа API проверяет на итоговом курсе. */
export const updateCourseSchema = courseFieldsBase.partial();
export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;

export const courseModuleInputSchema = z.object({
  title: z.string().trim().min(1).max(200),
});
export type CourseModuleInput = z.infer<typeof courseModuleInputSchema>;

const lessonFieldsBase = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(100_000),
  /** Пробный урок: открыт всем, чтобы зритель понял, подходит ли ему курс. */
  isPreview: z.boolean(),
  /** id загруженных файлов (POST /media/uploads) в порядке показа. */
  mediaIds: z.array(z.string()).max(MAX_MEDIA_PER_POST),
});
export const createLessonSchema = lessonFieldsBase.extend({
  body: lessonFieldsBase.shape.body.default(''),
  isPreview: lessonFieldsBase.shape.isPreview.default(false),
  mediaIds: lessonFieldsBase.shape.mediaIds.default([]),
});
export type CreateLessonInput = z.infer<typeof createLessonSchema>;
export const updateLessonSchema = lessonFieldsBase.partial();
export type UpdateLessonInput = z.infer<typeof updateLessonSchema>;

/** PUT /courses/:id/outline: новый порядок модулей и уроков (урок можно перенести в другой модуль). */
export const courseOutlineSchema = z.object({
  modules: z
    .array(
      z.object({
        id: z.string().min(1),
        lessonIds: z.array(z.string().min(1)).max(MAX_COURSE_LESSONS),
      }),
    )
    .max(MAX_COURSE_MODULES),
});
export type CourseOutlineInput = z.infer<typeof courseOutlineSchema>;

/** PUT /lessons/:id/progress: плеер сообщает позицию; completed отмечает урок пройденным (или снимает отметку). */
export const lessonProgressSchema = z.object({
  positionSec: z
    .number()
    .min(0)
    .max(24 * 60 * 60)
    .optional(),
  durationSec: z
    .number()
    .positive()
    .max(24 * 60 * 60)
    .nullable()
    .optional(),
  completed: z.boolean().optional(),
});
export type LessonProgressInput = z.infer<typeof lessonProgressSchema>;

export const purchaseCourseSchema = z.object({
  paymentMethodId: z.string().min(1),
});
export type PurchaseCourseInput = z.infer<typeof purchaseCourseSchema>;

const creatorRefSchema = z.object({
  id: z.string(),
  handle: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
});

/** Урок в оглавлении курса: без текста и файлов. */
export const lessonOutlineSchema = z.object({
  id: z.string(),
  moduleId: z.string(),
  title: z.string(),
  isPreview: z.boolean(),
  /** Длина видео урока (первого видео), если есть. */
  durationSec: z.number().nullable(),
  mediaCount: z.object({ image: z.number(), video: z.number() }),
  /** Зрителю урок закрыт. */
  locked: z.boolean(),
  /** Прогресс зрителя (null: не открывал или гость). */
  myProgress: z
    .object({
      positionSec: z.number(),
      durationSec: z.number().nullable(),
      completed: z.boolean(),
    })
    .nullable(),
});
export type LessonOutline = z.infer<typeof lessonOutlineSchema>;

/** Курс в списках (каталог, страница автора, «Мои курсы»). */
export const courseSummarySchema = z.object({
  id: z.string(),
  creatorId: z.string(),
  creator: creatorRefSchema,
  title: z.string(),
  description: z.string(),
  access: courseAccessSchema,
  minTier: z
    .object({ id: z.string(), title: z.string(), level: z.number() })
    .nullable(),
  /** Цена покупки (только для сайта; приложение цены не показывает). */
  priceTiyin: z.number().nullable(),
  cover: mediaViewSchema.nullable(),
  draft: z.boolean(),
  hidden: z.boolean(),
  publishedAt: z.string().nullable(),
  moduleCount: z.number(),
  lessonCount: z.number(),
  previewCount: z.number(),
  /** Сумма длин видео всех уроков, секунд. */
  totalDurationSec: z.number(),
  /** Курс закрыт зрителю (пробные уроки всё равно открыты). */
  locked: z.boolean(),
  accessReason: courseAccessReasonSchema,
  purchased: z.boolean(),
  /** Сколько учеников: купили или начали проходить. Видно всем. */
  students: z.number(),
  /** Прогресс зрителя; null у гостя и у того, кто ещё не начинал. */
  myProgress: z
    .object({
      completed: z.number(),
      total: z.number(),
      /** Урок, с которого продолжить. */
      nextLessonId: z.string().nullable(),
      lastActivityAt: z.string(),
    })
    .nullable(),
});
export type CourseSummary = z.infer<typeof courseSummarySchema>;

/** Страница курса: всё из списка плюс оглавление. */
export const courseDetailSchema = courseSummarySchema.extend({
  modules: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      lessons: z.array(lessonOutlineSchema),
    }),
  ),
});
export type CourseDetail = z.infer<typeof courseDetailSchema>;

/** Урок целиком. Закрытый урок приходит без body и media. */
export const lessonViewSchema = lessonOutlineSchema.extend({
  courseId: z.string(),
  moduleTitle: z.string(),
  accessReason: courseAccessReasonSchema,
  body: z.string().nullable(),
  media: z.array(mediaViewSchema),
  /** Номер урока в курсе (с 1) и сколько всего. */
  number: z.number(),
  total: z.number(),
  prevLessonId: z.string().nullable(),
  nextLessonId: z.string().nullable(),
  course: z.object({
    id: z.string(),
    title: z.string(),
    access: courseAccessSchema,
    priceTiyin: z.number().nullable(),
    minTier: z
      .object({ id: z.string(), title: z.string(), level: z.number() })
      .nullable(),
    creator: creatorRefSchema,
  }),
});
export type LessonView = z.infer<typeof lessonViewSchema>;
