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

// ---------- Тест к уроку ----------

export const QUIZ_LIMITS = { questions: 50, options: 8 } as const;

const quizIdSchema = z.string().trim().min(1).max(40);

export const quizQuestionInputSchema = z
  .object({
    id: quizIdSchema,
    text: z.string().trim().min(1).max(2000),
    /** Можно выбрать несколько вариантов; иначе ровно один верный. */
    multiple: z.boolean(),
    options: z
      .array(
        z.object({
          id: quizIdSchema,
          text: z.string().trim().min(1).max(500),
          correct: z.boolean(),
        }),
      )
      .min(2)
      .max(QUIZ_LIMITS.options),
  })
  .superRefine((q, ctx) => {
    const right = q.options.filter((o) => o.correct).length;
    if (right === 0)
      ctx.addIssue({ code: 'custom', message: 'Отметьте верный ответ' });
    if (!q.multiple && right > 1)
      ctx.addIssue({
        code: 'custom',
        message: 'В вопросе с одним ответом верным может быть только один',
      });
    if (new Set(q.options.map((o) => o.id)).size !== q.options.length)
      ctx.addIssue({ code: 'custom', message: 'Повторяются id вариантов' });
  });
export type QuizQuestionInput = z.infer<typeof quizQuestionInputSchema>;

/** Тест урока целиком (автор сохраняет весь тест сразу). */
export const lessonQuizSchema = z
  .object({
    /** Проходной балл: доля верных ответов, %. */
    passPercent: z.number().int().min(1).max(100),
    questions: z
      .array(quizQuestionInputSchema)
      .min(1)
      .max(QUIZ_LIMITS.questions),
  })
  .refine(
    (q) => new Set(q.questions.map((x) => x.id)).size === q.questions.length,
    { message: 'Повторяются id вопросов' },
  );
export type LessonQuiz = z.infer<typeof lessonQuizSchema>;

/** POST /lessons/:id/quiz/attempts: { [questionId]: выбранные optionId }. */
export const quizAttemptInputSchema = z.object({
  answers: z.record(
    z.string().max(40),
    z.array(z.string().max(40)).max(QUIZ_LIMITS.options),
  ),
});
export type QuizAttemptInput = z.infer<typeof quizAttemptInputSchema>;

/** Тест, как его видит ученик: без верных ответов (автору correct приходит). */
export const quizViewSchema = z.object({
  passPercent: z.number(),
  questions: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      multiple: z.boolean(),
      options: z.array(
        z.object({
          id: z.string(),
          text: z.string(),
          correct: z.boolean().optional(),
        }),
      ),
    }),
  ),
  /** Лучшая попытка ученика. */
  best: z
    .object({
      scorePercent: z.number(),
      passed: z.boolean(),
      at: z.string(),
    })
    .nullable(),
  attempts: z.number(),
});
export type QuizView = z.infer<typeof quizViewSchema>;

/** Итог попытки: по каждому вопросу только верно/неверно, верные ответы не раскрываем. */
export const quizAttemptResultSchema = z.object({
  scorePercent: z.number(),
  correct: z.number(),
  total: z.number(),
  passed: z.boolean(),
  results: z.array(z.object({ questionId: z.string(), correct: z.boolean() })),
  best: quizViewSchema.shape.best,
  attempts: z.number(),
  /** Урок отмечен пройденным (тест сдан). */
  lessonCompleted: z.boolean(),
});
export type QuizAttemptResult = z.infer<typeof quizAttemptResultSchema>;

// ---------- Домашнее задание ----------

export const homeworkStatusSchema = z.enum([
  'submitted',
  'accepted',
  'returned',
]);
export type HomeworkStatus = z.infer<typeof homeworkStatusSchema>;

export const HOMEWORK_LIMITS = {
  text: 20_000,
  files: 10,
  maxBytes: 20 * 1024 * 1024,
  contentTypes: [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'application/pdf',
  ],
} as const;

/** Шаг 1 загрузки файла к домашнему заданию: POST /homework/uploads, дальше PUT на upload.url. */
export const homeworkUploadSchema = z
  .object({
    contentType: z.string().min(1).max(100),
    sizeBytes: z.number().int().positive(),
    fileName: z.string().max(255).default(''),
  })
  .superRefine((v, ctx) => {
    if (
      !(HOMEWORK_LIMITS.contentTypes as readonly string[]).includes(
        v.contentType,
      )
    )
      ctx.addIssue({
        code: 'custom',
        path: ['contentType'],
        message: `Неподдерживаемый формат: ${v.contentType}`,
      });
    if (v.sizeBytes > HOMEWORK_LIMITS.maxBytes)
      ctx.addIssue({
        code: 'custom',
        path: ['sizeBytes'],
        message: 'Файл больше 20 МБ',
      });
  });
export type HomeworkUploadInput = z.infer<typeof homeworkUploadSchema>;

export const homeworkFileViewSchema = z.object({
  id: z.string(),
  fileName: z.string(),
  contentType: z.string(),
  sizeBytes: z.number(),
  /** Подписанная ссылка; null, пока файл не загружен. */
  url: z.string().nullable(),
});
export type HomeworkFileView = z.infer<typeof homeworkFileViewSchema>;

export const homeworkUploadTicketSchema = z.object({
  file: homeworkFileViewSchema,
  upload: z.object({
    url: z.string(),
    method: z.literal('PUT'),
    headers: z.record(z.string(), z.string()),
  }),
});
export type HomeworkUploadTicket = z.infer<typeof homeworkUploadTicketSchema>;

/** PUT /lessons/:id/homework: сдать (или пересдать) работу. Нужен текст или хотя бы один файл. */
export const submitHomeworkSchema = z
  .object({
    text: z.string().trim().max(HOMEWORK_LIMITS.text).default(''),
    fileIds: z.array(z.string()).max(HOMEWORK_LIMITS.files).default([]),
  })
  .refine((v) => v.text.length > 0 || v.fileIds.length > 0, {
    message: 'Напишите ответ или приложите файл',
  });
export type SubmitHomeworkInput = z.infer<typeof submitHomeworkSchema>;

/** PATCH /homework/:id: автор принимает работу или возвращает на доработку. */
export const reviewHomeworkSchema = z.object({
  status: z.enum(['accepted', 'returned']),
  feedback: z.string().trim().max(5000).default(''),
});
export type ReviewHomeworkInput = z.infer<typeof reviewHomeworkSchema>;

export const homeworkSubmissionViewSchema = z.object({
  id: z.string(),
  status: homeworkStatusSchema,
  text: z.string(),
  files: z.array(homeworkFileViewSchema),
  feedback: z.string().nullable(),
  submittedAt: z.string(),
  reviewedAt: z.string().nullable(),
});
export type HomeworkSubmissionView = z.infer<
  typeof homeworkSubmissionViewSchema
>;

/** Работа в студии автора: с учеником, уроком и курсом. */
export const studioHomeworkSchema = homeworkSubmissionViewSchema.extend({
  student: z.object({
    id: z.string(),
    displayName: z.string(),
  }),
  lesson: z.object({ id: z.string(), title: z.string(), homework: z.string() }),
  course: z.object({ id: z.string(), title: z.string() }),
});
export type StudioHomework = z.infer<typeof studioHomeworkSchema>;

export const studioHomeworkPageSchema = z.object({
  items: z.array(studioHomeworkSchema),
  nextCursor: z.string().nullable(),
  /** Сколько работ ждут проверки (по всем курсам автора). */
  pending: z.number(),
});
export type StudioHomeworkPage = z.infer<typeof studioHomeworkPageSchema>;

// ---------- Урок ----------

const lessonFieldsBase = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(100_000),
  /** Пробный урок: открыт всем, чтобы зритель понял, подходит ли ему курс. */
  isPreview: z.boolean(),
  /** id загруженных файлов (POST /media/uploads) в порядке показа. */
  mediaIds: z.array(z.string()).max(MAX_MEDIA_PER_POST),
  /** Текст домашнего задания; null или пустая строка: задания нет. */
  homework: z
    .string()
    .trim()
    .max(10_000)
    .nullable()
    .transform((v) => v || null),
  /** Тест к уроку; null: теста нет. */
  quiz: lessonQuizSchema.nullable(),
});
export const createLessonSchema = lessonFieldsBase.extend({
  body: lessonFieldsBase.shape.body.default(''),
  isPreview: lessonFieldsBase.shape.isPreview.default(false),
  mediaIds: lessonFieldsBase.shape.mediaIds.default([]),
  homework: lessonFieldsBase.shape.homework.default(null),
  quiz: lessonFieldsBase.shape.quiz.default(null),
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
  /** В уроке есть домашнее задание / тест. */
  hasHomework: z.boolean(),
  hasQuiz: z.boolean(),
  /** Статус домашнего задания зрителя (null: не сдавал). */
  myHomework: homeworkStatusSchema.nullable(),
  /** Тест: null не проходил, true сдан, false не набрал проходной балл. */
  myQuizPassed: z.boolean().nullable(),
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
  /** Домашнее задание (null: нет или урок закрыт). */
  homework: z
    .object({
      prompt: z.string(),
      submission: homeworkSubmissionViewSchema.nullable(),
    })
    .nullable(),
  /** Тест (null: нет или урок закрыт). */
  quiz: quizViewSchema.nullable(),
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
