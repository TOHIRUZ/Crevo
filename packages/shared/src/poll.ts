import { z } from 'zod';

// Опросы автора: «что снять дальше» в посте для подписчиков и опросы для учеников курса.
// Голосует тот, кому открыт пост или курс. Кто как голосовал, не видит никто, даже автор.

export const MIN_POLL_OPTIONS = 2;
export const MAX_POLL_OPTIONS = 10;
export const MAX_POLL_QUESTION = 200;
export const MAX_POLL_OPTION = 100;
/** Опросов в одном курсе (открытых и закрытых). */
export const MAX_COURSE_POLLS = 100;

export const pollInputSchema = z
  .object({
    question: z.string().trim().min(1).max(MAX_POLL_QUESTION),
    options: z
      .array(z.string().trim().min(1).max(MAX_POLL_OPTION))
      .min(MIN_POLL_OPTIONS)
      .max(MAX_POLL_OPTIONS),
    /** Можно выбрать несколько вариантов. */
    multiple: z.boolean().default(false),
    /** Когда опрос закроется сам; null: пока автор не закроет. */
    closesAt: z.coerce.date().nullable().default(null),
  })
  .refine(
    (p) =>
      new Set(p.options.map((o) => o.toLocaleLowerCase())).size ===
      p.options.length,
    { message: 'options: варианты не должны повторяться', path: ['options'] },
  );
export type PollInput = z.infer<typeof pollInputSchema>;

/** PUT /polls/:id/vote. Пустой список отзывает голос. */
export const pollVoteSchema = z.object({
  optionIds: z.array(z.string().min(1)).max(MAX_POLL_OPTIONS),
});
export type PollVoteInput = z.infer<typeof pollVoteSchema>;

export const pollOptionViewSchema = z.object({
  id: z.string(),
  text: z.string(),
  /** null, пока зритель не проголосовал (чтобы не подталкивать к лидеру). Автор видит всегда. */
  votes: z.number().nullable(),
  /** Зритель выбрал этот вариант. */
  mine: z.boolean(),
});

export const pollViewSchema = z.object({
  id: z.string(),
  /** Опрос в посте (подписчики) или в курсе (ученики): одно из двух. */
  postId: z.string().nullable(),
  courseId: z.string().nullable(),
  question: z.string(),
  multiple: z.boolean(),
  options: z.array(pollOptionViewSchema),
  /** Сколько человек проголосовало (null вместе с votes). */
  voters: z.number().nullable(),
  closesAt: z.string().nullable(),
  /** Закрыт: автором или по времени. Голосовать уже нельзя, итоги видны всем, у кого есть доступ. */
  closed: z.boolean(),
  /** Зритель может голосовать сейчас: есть доступ, опрос открыт, это не автор. */
  canVote: z.boolean(),
  /** Зритель автор: может закрыть и удалить. */
  canManage: z.boolean(),
  createdAt: z.string(),
});
export type PollView = z.infer<typeof pollViewSchema>;
export type PollOptionView = z.infer<typeof pollOptionViewSchema>;
