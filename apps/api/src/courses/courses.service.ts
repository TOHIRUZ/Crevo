// Онлайн-курсы: автор собирает курс из модулей и уроков, ученики проходят его на сайте, в приложении и на ТВ.
// Купить курс можно только на сайте (Payme/Click), см. SubscriptionsService.purchaseCourse.
import { Inject, Injectable } from '@nestjs/common';
import {
  type CourseDetail,
  type CourseOutlineInput,
  type CourseSummary,
  type CreateCourseInput,
  type CreateLessonInput,
  type HomeworkStatus,
  type LessonQuiz,
  type LessonOutline,
  type LessonProgressInput,
  type LessonView,
  type QuizView,
  MAX_COURSE_LESSONS,
  MAX_COURSE_MODULES,
  type UpdateCourseInput,
  type UpdateLessonInput,
  courseRuleError,
  lessonQuizSchema,
} from '@crevo/shared';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { requireCreator } from '../creators/creators.service.js';
import {
  type CourseAccessDecision,
  type SubscriptionForAccess,
  type Viewer,
  canViewCourse,
  canViewLesson,
} from '../domain/access.js';
import { Prisma, type Media } from '../generated/prisma/client.js';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { HomeworkFilesService } from './homework-files.service.js';

const creatorRef = {
  id: true,
  handle: true,
  displayName: true,
  avatarUrl: true,
} as const;

/** Всё, что нужно для карточки и страницы курса. Уроки без текста, файлы только тип и длина. */
const courseInclude = {
  minTier: { select: { id: true, title: true, level: true } },
  cover: true,
  creator: { select: creatorRef },
  modules: {
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select: {
      id: true,
      title: true,
      lessons: {
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          moduleId: true,
          title: true,
          isPreview: true,
          homework: true,
          quiz: true,
          media: {
            orderBy: { position: 'asc' },
            select: { kind: true, durationSec: true },
          },
        },
      },
    },
  },
} satisfies Prisma.CourseInclude;

type CourseRow = Prisma.CourseGetPayload<{ include: typeof courseInclude }>;
type LessonRow = CourseRow['modules'][number]['lessons'][number];

/** Опубликованный курс действующего автора: то, что видят все, кроме самого автора. */
const publishedWhere = (): Prisma.CourseWhereInput => ({
  draft: false,
  hiddenAt: null,
  creator: { deletedAt: null, user: { blockedAt: null } },
});

/** Видео досмотрено почти до конца: урок считаем пройденным. */
const COMPLETE_RATIO = 0.9;

type Progress = {
  lessonId: string;
  courseId: string;
  positionSec: number;
  durationSec: number | null;
  completedAt: Date | null;
  updatedAt: Date;
};

/** Что знаем о зрителе для пачки курсов: подписки, покупки, прогресс, число учеников. */
type Context = {
  subs: Map<string, SubscriptionForAccess>;
  purchased: Set<string>;
  progress: Map<string, Progress>;
  students: Map<string, number>;
  /** Статус домашнего задания зрителя по уроку. */
  homework: Map<string, HomeworkStatus>;
  /** Лучшая попытка теста зрителя по уроку и число попыток. */
  quiz: Map<string, QuizBest>;
};

type QuizBest = {
  scorePercent: number;
  passed: boolean;
  at: Date;
  attempts: number;
};

/** Тест из базы (JSON). Испорченный или старый формат считаем отсутствующим. */
export function parseQuiz(raw: unknown): LessonQuiz | null {
  if (raw === null || raw === undefined) return null;
  const parsed = lessonQuizSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

@Injectable()
export class CoursesService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(HomeworkFilesService)
    private readonly homeworkFiles: HomeworkFilesService,
  ) {}

  // ---------- Для зрителя ----------

  /** Каталог курсов всех авторов, новые сверху, с поиском по названию. */
  async catalog(
    viewer: Viewer | null,
    opts: { q?: string; cursor?: string; limit?: string },
  ) {
    const limit = clampLimit(opts.limit, 24, 60);
    const q = opts.q?.trim().slice(0, 100);
    const rows = await this.db.course.findMany({
      where: {
        AND: [
          publishedWhere(),
          q
            ? {
                OR: [
                  { title: { contains: q, mode: 'insensitive' } },
                  { description: { contains: q, mode: 'insensitive' } },
                  {
                    creator: {
                      displayName: { contains: q, mode: 'insensitive' },
                    },
                  },
                ],
              }
            : {},
        ],
      },
      include: courseInclude,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    return {
      items: await this.summaries(viewer, page),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  /** Курсы на странице автора. Автор видит и черновики. */
  async listByCreator(viewer: Viewer | null, handle: string) {
    const creator = await this.db.creatorProfile.findUnique({
      where: { handle: handle.toLowerCase() },
      include: { user: { select: { blockedAt: true } } },
    });
    if (!creator || creator.deletedAt) throw notFound('Автор');
    const isOwner = viewer?.creatorProfileId === creator.id;
    if (creator.user.blockedAt && !isOwner) throw notFound('Автор');
    const rows = await this.db.course.findMany({
      where: {
        creatorId: creator.id,
        ...(isOwner ? {} : { draft: false, hiddenAt: null }),
      },
      include: courseInclude,
      orderBy: [{ createdAt: 'desc' }],
    });
    return { items: await this.summaries(viewer, rows) };
  }

  /**
   * «Мои курсы»: купленные, начатые и открытые по подписке. Сначала те, где занимался недавно.
   */
  async mine(viewer: Viewer) {
    const now = new Date();
    const [bought, started, subs] = await Promise.all([
      this.db.coursePurchase.findMany({
        where: { userId: viewer.userId },
        select: { courseId: true },
      }),
      this.db.lessonProgress.findMany({
        where: { userId: viewer.userId },
        distinct: ['courseId'],
        select: { courseId: true },
      }),
      this.db.subscription.findMany({
        where: { subscriberId: viewer.userId, status: { not: 'expired' } },
        select: { creatorId: true },
      }),
    ]);
    const ids = new Set([...bought, ...started].map((r) => r.courseId));
    const rows = await this.db.course.findMany({
      where: {
        AND: [
          publishedWhere(),
          {
            OR: [
              { id: { in: [...ids] } },
              {
                creatorId: { in: subs.map((s) => s.creatorId) },
                access: { in: ['subscribers', 'tier'] },
              },
            ],
          },
        ],
      },
      include: courseInclude,
      orderBy: [{ publishedAt: 'desc' }],
      take: 200,
    });
    const items = (await this.summaries(viewer, rows, now)).filter(
      // Курсы по подписке показываем, только если подписка их действительно открывает.
      (c) => !c.locked || ids.has(c.id),
    );
    // Начатые сверху (по последнему занятию), остальные по дате публикации.
    items.sort((a, b) => {
      const ta = a.myProgress ? Date.parse(a.myProgress.lastActivityAt) : 0;
      const tb = b.myProgress ? Date.parse(b.myProgress.lastActivityAt) : 0;
      return tb - ta;
    });
    return { items };
  }

  /** Курсы автора в студии, с черновиками. */
  async studioList(viewer: Viewer) {
    const creatorId = requireCreator(viewer);
    const rows = await this.db.course.findMany({
      where: { creatorId },
      include: courseInclude,
      orderBy: [{ createdAt: 'desc' }],
    });
    return { items: await this.summaries(viewer, rows) };
  }

  /** Страница курса: описание, оглавление, доступ и прогресс зрителя. */
  async getOne(viewer: Viewer | null, courseId: string): Promise<CourseDetail> {
    const row = await this.visibleCourse(viewer, courseId);
    const ctx = await this.context(viewer, [row]);
    return this.detail(viewer, row, ctx);
  }

  /** Урок целиком. Закрытый урок без текста и файлов, но с оглавлением вокруг (prev/next). */
  async lesson(viewer: Viewer | null, lessonId: string): Promise<LessonView> {
    const lesson = await this.db.courseLesson.findUnique({
      where: { id: lessonId },
      include: { media: { orderBy: { position: 'asc' } } },
    });
    if (!lesson) throw notFound('Урок');
    const course = await this.visibleCourse(viewer, lesson.courseId);
    const ctx = await this.context(viewer, [course]);
    const courseAccess = this.access(viewer, course, ctx);
    const access = canViewLesson(lesson, courseAccess);
    const isOwner = viewer?.creatorProfileId === course.creatorId;
    const quiz = parseQuiz(lesson.quiz);
    const submission =
      viewer && access.allowed && lesson.homework
        ? await this.db.homeworkSubmission.findUnique({
            where: { lessonId_userId: { lessonId, userId: viewer.userId } },
            include: { files: { orderBy: { position: 'asc' } } },
          })
        : null;
    const flat = course.modules.flatMap((m) => m.lessons);
    const index = flat.findIndex((l) => l.id === lesson.id);
    const mod = course.modules.find((m) => m.id === lesson.moduleId)!;
    const outline = this.outline(
      flat[index] ?? { ...lesson, media: lesson.media },
      courseAccess,
      ctx,
    );
    return {
      ...outline,
      courseId: course.id,
      moduleTitle: mod?.title ?? '',
      accessReason: access.reason,
      body: access.allowed ? lesson.body : null,
      media: access.allowed ? await this.signMedia(lesson.media) : [],
      number: index + 1,
      total: flat.length,
      prevLessonId: index > 0 ? flat[index - 1].id : null,
      nextLessonId: index + 1 < flat.length ? flat[index + 1].id : null,
      homework:
        access.allowed && lesson.homework
          ? {
              prompt: lesson.homework,
              submission: submission
                ? await this.submissionView(submission)
                : null,
            }
          : null,
      quiz:
        access.allowed && quiz
          ? quizView(quiz, ctx.quiz.get(lesson.id) ?? null, isOwner)
          : null,
      course: {
        id: course.id,
        title: course.title,
        access: course.access,
        priceTiyin: course.priceTiyin,
        minTier: course.minTier,
        creator: course.creator,
      },
    };
  }

  /**
   * Прогресс по уроку. Позиция от плеера; урок становится пройденным, когда видео досмотрено
   * на 90% или ученик отметил его сам (completed: true). completed: false снимает отметку.
   */
  async saveProgress(
    viewer: Viewer,
    lessonId: string,
    input: LessonProgressInput,
    now = new Date(),
  ) {
    const lesson = await this.db.courseLesson.findUnique({
      where: { id: lessonId },
      select: { id: true, courseId: true, isPreview: true },
    });
    if (!lesson) throw notFound('Урок');
    const course = await this.visibleCourse(viewer, lesson.courseId);
    const ctx = await this.context(viewer, [course]);
    if (!canViewLesson(lesson, this.access(viewer, course, ctx)).allowed)
      throw forbidden('lesson_locked');

    const prev = await this.db.lessonProgress.findUnique({
      where: { userId_lessonId: { userId: viewer.userId, lessonId } },
    });
    const positionSec = input.positionSec ?? prev?.positionSec ?? 0;
    const durationSec =
      input.durationSec === undefined
        ? (prev?.durationSec ?? null)
        : input.durationSec;
    const watchedEnough =
      input.positionSec !== undefined &&
      !!durationSec &&
      positionSec >= durationSec * COMPLETE_RATIO;
    let completedAt = prev?.completedAt ?? null;
    if (input.completed === false) completedAt = null;
    else if ((input.completed || watchedEnough) && !completedAt)
      completedAt = now;
    const saved = await this.db.lessonProgress.upsert({
      where: { userId_lessonId: { userId: viewer.userId, lessonId } },
      create: {
        userId: viewer.userId,
        lessonId,
        courseId: lesson.courseId,
        positionSec,
        durationSec,
        completedAt,
      },
      update: { positionSec, durationSec, completedAt },
    });
    return {
      lessonId,
      positionSec: saved.positionSec,
      durationSec: saved.durationSec,
      completed: Boolean(saved.completedAt),
    };
  }

  /**
   * Урок, открытый зрителю: для домашних заданий и тестов. Бросает 403 lesson_locked,
   * если урок закрыт (не куплен, нет подписки).
   */
  async openLesson(viewer: Viewer, lessonId: string) {
    const lesson = await this.db.courseLesson.findUnique({
      where: { id: lessonId },
    });
    if (!lesson) throw notFound('Урок');
    const course = await this.visibleCourse(viewer, lesson.courseId);
    const ctx = await this.context(viewer, [course]);
    if (!canViewLesson(lesson, this.access(viewer, course, ctx)).allowed)
      throw forbidden('lesson_locked');
    return { lesson, course, best: ctx.quiz.get(lessonId) ?? null };
  }

  /** Отметить урок пройденным (тест сдан, домашнее задание принято). Позицию видео не трогает. */
  async markCompleted(
    userId: string,
    lesson: { id: string; courseId: string },
    now = new Date(),
  ) {
    await this.db.lessonProgress.upsert({
      where: { userId_lessonId: { userId, lessonId: lesson.id } },
      create: {
        userId,
        lessonId: lesson.id,
        courseId: lesson.courseId,
        completedAt: now,
      },
      update: {},
    });
    await this.db.lessonProgress.updateMany({
      where: { userId, lessonId: lesson.id, completedAt: null },
      data: { completedAt: now },
    });
  }

  async submissionView(
    s: Prisma.HomeworkSubmissionGetPayload<{ include: { files: true } }>,
  ) {
    return {
      id: s.id,
      status: s.status,
      text: s.text,
      files: await Promise.all(s.files.map((f) => this.homeworkFiles.view(f))),
      feedback: s.feedback,
      submittedAt: s.submittedAt.toISOString(),
      reviewedAt: s.reviewedAt?.toISOString() ?? null,
    };
  }

  // ---------- Для автора ----------

  async create(viewer: Viewer, input: CreateCourseInput) {
    const creatorId = requireCreator(viewer);
    await this.assertOwnTier(creatorId, input.minTierId);
    const { coverMediaId, ...data } = input;
    const course = await this.db.$transaction(async (tx) => {
      const created = await tx.course.create({
        data: {
          ...data,
          minTierId: data.minTierId ?? null,
          priceTiyin: data.priceTiyin ?? null,
          draft: true,
          creatorId,
          // Сразу заводим первый модуль: автору остаётся добавить уроки.
          modules: { create: { title: 'Модуль 1', position: 0 } },
        },
      });
      if (coverMediaId)
        await this.media.setCourseCover(
          tx,
          creatorId,
          created.id,
          coverMediaId,
        );
      return created;
    });
    return this.getOne(viewer, course.id);
  }

  async update(viewer: Viewer, courseId: string, input: UpdateCourseInput) {
    const course = await this.ownCourse(viewer, courseId);
    const merged = {
      access: input.access ?? course.access,
      minTierId:
        input.minTierId === undefined ? course.minTierId : input.minTierId,
      priceTiyin:
        input.priceTiyin === undefined ? course.priceTiyin : input.priceTiyin,
    };
    const ruleError = courseRuleError(merged);
    if (ruleError) throw badRequest('validation_error', ruleError);
    await this.assertOwnTier(course.creatorId, merged.minTierId);
    if (input.draft === true && !course.draft) {
      // Купившие заплатили за доступ навсегда: спрятать от них курс нельзя.
      const sold = await this.db.coursePurchase.count({ where: { courseId } });
      if (sold > 0) throw conflict('course_has_students');
    }
    if (input.draft === false && course.draft) {
      const lessons = await this.db.courseLesson.count({
        where: { courseId },
      });
      if (lessons === 0) throw badRequest('course_empty');
    }
    const { coverMediaId, ...data } = input;
    const dropped = await this.db.$transaction(async (tx) => {
      await tx.course.update({
        where: { id: courseId },
        data: {
          ...data,
          minTierId: merged.minTierId ?? null,
          priceTiyin: merged.priceTiyin ?? null,
          ...(input.draft === false && !course.publishedAt
            ? { publishedAt: new Date() }
            : {}),
        },
      });
      return coverMediaId === undefined
        ? []
        : this.media.setCourseCover(
            tx,
            course.creatorId,
            courseId,
            coverMediaId,
          );
    });
    await this.media.purge(dropped);
    return this.getOne(viewer, courseId);
  }

  /**
   * Удалить курс можно, пока его никто не купил: купившие заплатили за доступ навсегда.
   * Купленный курс нельзя ни удалить, ни вернуть в черновики (см. update); снять с продажи можно, убрав цену.
   */
  async remove(viewer: Viewer, courseId: string) {
    const course = await this.ownCourse(viewer, courseId);
    const sold = await this.db.coursePurchase.count({ where: { courseId } });
    if (sold > 0) throw conflict('course_has_students');
    const homeworkFiles = await this.db.homeworkFile.findMany({
      where: { submission: { courseId } },
      select: { storageKey: true },
    });
    const files = await this.db.$transaction(async (tx) => {
      await tx.homeworkFile.deleteMany({
        where: { submission: { courseId } },
      });
      const items = await tx.media.findMany({
        where: {
          OR: [
            { lesson: { courseId } },
            ...(course.coverMediaId ? [{ id: course.coverMediaId }] : []),
          ],
        },
      });
      await tx.media.deleteMany({
        where: { id: { in: items.map((m) => m.id) } },
      });
      await tx.course.delete({ where: { id: courseId } });
      return items;
    });
    await this.media.purge(files);
    await this.homeworkFiles.purge(homeworkFiles);
  }

  async addModule(viewer: Viewer, courseId: string, title: string) {
    await this.ownCourse(viewer, courseId);
    const count = await this.db.courseModule.count({ where: { courseId } });
    if (count >= MAX_COURSE_MODULES) throw badRequest('too_many_modules');
    await this.db.courseModule.create({
      data: { courseId, title, position: count },
    });
    return this.getOne(viewer, courseId);
  }

  async renameModule(viewer: Viewer, moduleId: string, title: string) {
    const mod = await this.ownModule(viewer, moduleId);
    await this.db.courseModule.update({
      where: { id: moduleId },
      data: { title },
    });
    return this.getOne(viewer, mod.courseId);
  }

  /** Удалить модуль вместе с уроками и их файлами. */
  async removeModule(viewer: Viewer, moduleId: string) {
    const mod = await this.ownModule(viewer, moduleId);
    const files = await this.db.$transaction(async (tx) => {
      const items = await tx.media.findMany({
        where: { lesson: { moduleId } },
      });
      await tx.media.deleteMany({
        where: { id: { in: items.map((m) => m.id) } },
      });
      await tx.courseModule.delete({ where: { id: moduleId } });
      return items;
    });
    await this.media.purge(files);
    await this.unpublishIfEmpty(mod.courseId);
    return this.getOne(viewer, mod.courseId);
  }

  /** Новый порядок модулей и уроков. Должны быть перечислены все модули и все уроки курса. */
  async reorder(viewer: Viewer, courseId: string, input: CourseOutlineInput) {
    await this.ownCourse(viewer, courseId);
    const [modules, lessons] = await Promise.all([
      this.db.courseModule.findMany({
        where: { courseId },
        select: { id: true },
      }),
      this.db.courseLesson.findMany({
        where: { courseId },
        select: { id: true },
      }),
    ]);
    const givenModules = input.modules.map((m) => m.id);
    const givenLessons = input.modules.flatMap((m) => m.lessonIds);
    if (
      !sameSet(
        givenModules,
        modules.map((m) => m.id),
      ) ||
      !sameSet(
        givenLessons,
        lessons.map((l) => l.id),
      )
    )
      throw badRequest('outline_mismatch');
    await this.db.$transaction([
      ...input.modules.map((m, position) =>
        this.db.courseModule.update({
          where: { id: m.id },
          data: { position },
        }),
      ),
      ...input.modules.flatMap((m) =>
        m.lessonIds.map((id, position) =>
          this.db.courseLesson.update({
            where: { id },
            data: { moduleId: m.id, position },
          }),
        ),
      ),
    ]);
    return this.getOne(viewer, courseId);
  }

  async addLesson(viewer: Viewer, moduleId: string, input: CreateLessonInput) {
    const mod = await this.ownModule(viewer, moduleId);
    const total = await this.db.courseLesson.count({
      where: { courseId: mod.courseId },
    });
    if (total >= MAX_COURSE_LESSONS) throw badRequest('too_many_lessons');
    const position = await this.db.courseLesson.count({ where: { moduleId } });
    const { mediaIds, quiz, ...data } = input;
    const lesson = await this.db.$transaction(async (tx) => {
      const created = await tx.courseLesson.create({
        data: {
          ...data,
          quiz: quiz ?? Prisma.DbNull,
          moduleId,
          courseId: mod.courseId,
          position,
        },
      });
      await this.media.attachToLesson(
        tx,
        mod.course.creatorId,
        created.id,
        mediaIds,
      );
      return created;
    });
    return this.lessonForEditor(viewer, lesson.id);
  }

  async updateLesson(
    viewer: Viewer,
    lessonId: string,
    input: UpdateLessonInput,
  ) {
    const lesson = await this.ownLesson(viewer, lessonId);
    const { mediaIds, quiz, ...data } = input;
    const dropped = await this.db.$transaction(async (tx) => {
      await tx.courseLesson.update({
        where: { id: lessonId },
        data: {
          ...data,
          ...(quiz === undefined ? {} : { quiz: quiz ?? Prisma.DbNull }),
        },
      });
      return mediaIds
        ? this.media.attachToLesson(
            tx,
            lesson.course.creatorId,
            lessonId,
            mediaIds,
          )
        : [];
    });
    await this.media.purge(dropped);
    return this.lessonForEditor(viewer, lessonId);
  }

  async removeLesson(viewer: Viewer, lessonId: string) {
    const lesson = await this.ownLesson(viewer, lessonId);
    const homeworkFiles = await this.db.homeworkFile.findMany({
      where: { submission: { lessonId } },
      select: { storageKey: true },
    });
    const files = await this.db.$transaction(async (tx) => {
      await tx.homeworkFile.deleteMany({
        where: { submission: { lessonId } },
      });
      const items = await tx.media.findMany({ where: { lessonId } });
      await tx.media.deleteMany({
        where: { id: { in: items.map((m) => m.id) } },
      });
      await tx.courseLesson.delete({ where: { id: lessonId } });
      return items;
    });
    await this.media.purge(files);
    await this.homeworkFiles.purge(homeworkFiles);
    await this.unpublishIfEmpty(lesson.courseId);
  }

  /** Урок для редактора: всё открыто автору. */
  lessonForEditor(viewer: Viewer, lessonId: string) {
    return this.lesson(viewer, lessonId);
  }

  // ---------- Внутреннее ----------

  private signMedia = (items: Media[]) =>
    Promise.all(items.map((m) => this.media.view(m)));

  /** Курс, который зритель может видеть: опубликованный, или свой, или любой для админа. */
  private async visibleCourse(viewer: Viewer | null, courseId: string) {
    const row = await this.db.course.findUnique({
      where: { id: courseId },
      include: {
        ...courseInclude,
        creator: {
          select: {
            ...creatorRef,
            deletedAt: true,
            user: { select: { blockedAt: true } },
          },
        },
      },
    });
    if (!row) throw notFound('Курс');
    const isOwner = viewer?.creatorProfileId === row.creatorId;
    const isAdmin = viewer?.role === 'admin';
    if (
      row.creator.deletedAt ||
      (!isOwner &&
        !isAdmin &&
        (row.draft || row.hiddenAt || row.creator.user.blockedAt))
    )
      throw notFound('Курс');
    const { deletedAt: _d, user: _u, ...creator } = row.creator;
    return { ...row, creator } as CourseRow;
  }

  private async context(
    viewer: Viewer | null,
    rows: CourseRow[],
  ): Promise<Context> {
    const ids = rows.map((r) => r.id);
    const creatorIds = [...new Set(rows.map((r) => r.creatorId))];
    const [subs, bought, progress, students, homework, attempts] =
      await Promise.all([
        viewer && creatorIds.length
          ? this.db.subscription.findMany({
              where: {
                subscriberId: viewer.userId,
                creatorId: { in: creatorIds },
              },
              include: { tier: { select: { level: true } } },
            })
          : [],
        viewer && ids.length
          ? this.db.coursePurchase.findMany({
              where: { userId: viewer.userId, courseId: { in: ids } },
              select: { courseId: true },
            })
          : [],
        viewer && ids.length
          ? this.db.lessonProgress.findMany({
              where: { userId: viewer.userId, courseId: { in: ids } },
            })
          : [],
        ids.length
          ? this.db.$queryRaw<{ courseId: string; n: bigint }[]>`
            SELECT "courseId", COUNT(DISTINCT "userId") AS n FROM (
              SELECT "courseId", "userId" FROM "CoursePurchase" WHERE "courseId" = ANY(${ids})
              UNION
              SELECT "courseId", "userId" FROM "LessonProgress" WHERE "courseId" = ANY(${ids})
            ) s GROUP BY "courseId"`
          : [],
        viewer && ids.length
          ? this.db.homeworkSubmission.findMany({
              where: { userId: viewer.userId, courseId: { in: ids } },
              select: { lessonId: true, status: true },
            })
          : [],
        viewer && ids.length
          ? this.db.quizAttempt.findMany({
              where: { userId: viewer.userId, courseId: { in: ids } },
              select: {
                lessonId: true,
                scorePercent: true,
                passed: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'asc' },
            })
          : [],
      ]);
    const quiz = new Map<string, QuizBest>();
    for (const a of attempts) {
      const prev = quiz.get(a.lessonId);
      const better =
        !prev ||
        (a.passed && !prev.passed) ||
        (a.passed === prev.passed && a.scorePercent > prev.scorePercent);
      quiz.set(
        a.lessonId,
        better
          ? {
              scorePercent: a.scorePercent,
              passed: a.passed,
              at: a.createdAt,
              attempts: (prev?.attempts ?? 0) + 1,
            }
          : { ...prev, attempts: prev.attempts + 1 },
      );
    }
    return {
      subs: new Map(
        subs.map((s) => [
          s.creatorId,
          {
            status: s.status,
            currentPeriodEnd: s.currentPeriodEnd,
            tierLevel: s.tier.level,
          },
        ]),
      ),
      purchased: new Set(bought.map((b) => b.courseId)),
      progress: new Map(progress.map((p) => [p.lessonId, p])),
      students: new Map(students.map((s) => [s.courseId, Number(s.n)])),
      homework: new Map(homework.map((h) => [h.lessonId, h.status])),
      quiz,
    };
  }

  private access(
    viewer: Viewer | null,
    row: CourseRow,
    ctx: Context,
    now = new Date(),
  ): CourseAccessDecision {
    return canViewCourse(
      viewer,
      {
        creatorId: row.creatorId,
        access: row.access,
        minTierLevel: row.minTier?.level,
        purchased: ctx.purchased.has(row.id),
      },
      ctx.subs.get(row.creatorId) ?? null,
      now,
    );
  }

  private outline(
    lesson: LessonRow,
    courseAccess: CourseAccessDecision,
    ctx: Context,
  ): LessonOutline {
    const p = ctx.progress.get(lesson.id);
    return {
      id: lesson.id,
      moduleId: lesson.moduleId,
      title: lesson.title,
      isPreview: lesson.isPreview,
      durationSec:
        lesson.media.find((m) => m.kind === 'video')?.durationSec ?? null,
      mediaCount: {
        image: lesson.media.filter((m) => m.kind === 'image').length,
        video: lesson.media.filter((m) => m.kind === 'video').length,
      },
      locked: !canViewLesson(lesson, courseAccess).allowed,
      hasHomework: Boolean(lesson.homework),
      hasQuiz: Boolean(parseQuiz(lesson.quiz)),
      myHomework: ctx.homework.get(lesson.id) ?? null,
      myQuizPassed: ctx.quiz.get(lesson.id)?.passed ?? null,
      myProgress: p
        ? {
            positionSec: p.positionSec,
            durationSec: p.durationSec,
            completed: Boolean(p.completedAt),
          }
        : null,
    };
  }

  private async summary(
    viewer: Viewer | null,
    row: CourseRow,
    ctx: Context,
    now = new Date(),
  ): Promise<CourseSummary> {
    const access = this.access(viewer, row, ctx, now);
    const flat = row.modules.flatMap((m) => m.lessons);
    const mine = flat
      .map((l) => ctx.progress.get(l.id))
      .filter((p): p is Progress => Boolean(p));
    let myProgress: CourseSummary['myProgress'] = null;
    if (mine.length) {
      const last = mine.reduce((a, b) => (a.updatedAt > b.updatedAt ? a : b));
      const done = (id: string) => Boolean(ctx.progress.get(id)?.completedAt);
      const lastIndex = flat.findIndex((l) => l.id === last.lessonId);
      // Продолжить: начатый, но не пройденный урок; иначе следующий непройденный после него; иначе первый непройденный.
      const next = !last.completedAt
        ? flat[lastIndex]
        : (flat.slice(lastIndex + 1).find((l) => !done(l.id)) ??
          flat.find((l) => !done(l.id)));
      myProgress = {
        completed: flat.filter((l) => done(l.id)).length,
        total: flat.length,
        nextLessonId: next?.id ?? null,
        lastActivityAt: last.updatedAt.toISOString(),
      };
    }
    return {
      id: row.id,
      creatorId: row.creatorId,
      creator: row.creator,
      title: row.title,
      description: row.description,
      access: row.access,
      minTier: row.minTier,
      priceTiyin: row.priceTiyin,
      cover: row.cover ? await this.media.view(row.cover) : null,
      draft: row.draft,
      hidden: Boolean(row.hiddenAt),
      publishedAt: row.publishedAt?.toISOString() ?? null,
      moduleCount: row.modules.length,
      lessonCount: flat.length,
      previewCount: flat.filter((l) => l.isPreview).length,
      totalDurationSec: Math.round(
        flat.reduce(
          (sum, l) =>
            sum + (l.media.find((m) => m.kind === 'video')?.durationSec ?? 0),
          0,
        ),
      ),
      locked: !access.allowed,
      accessReason: access.reason,
      purchased: ctx.purchased.has(row.id),
      students: ctx.students.get(row.id) ?? 0,
      myProgress,
    };
  }

  private async summaries(
    viewer: Viewer | null,
    rows: CourseRow[],
    now = new Date(),
  ) {
    const ctx = await this.context(viewer, rows);
    return Promise.all(rows.map((r) => this.summary(viewer, r, ctx, now)));
  }

  private async detail(
    viewer: Viewer | null,
    row: CourseRow,
    ctx: Context,
  ): Promise<CourseDetail> {
    const access = this.access(viewer, row, ctx);
    return {
      ...(await this.summary(viewer, row, ctx)),
      modules: row.modules.map((m) => ({
        id: m.id,
        title: m.title,
        lessons: m.lessons.map((l) => this.outline(l, access, ctx)),
      })),
    };
  }

  /** Последний урок удалён: опубликованный курс без уроков возвращаем в черновики. */
  private async unpublishIfEmpty(courseId: string) {
    const left = await this.db.courseLesson.count({ where: { courseId } });
    if (left === 0)
      await this.db.course.update({
        where: { id: courseId },
        data: { draft: true },
      });
  }

  private async ownCourse(viewer: Viewer, courseId: string) {
    const creatorId = requireCreator(viewer);
    const course = await this.db.course.findUnique({ where: { id: courseId } });
    if (!course || course.creatorId !== creatorId) throw notFound('Курс');
    return course;
  }

  private async ownModule(viewer: Viewer, moduleId: string) {
    const creatorId = requireCreator(viewer);
    const mod = await this.db.courseModule.findUnique({
      where: { id: moduleId },
      include: { course: { select: { creatorId: true } } },
    });
    if (!mod || mod.course.creatorId !== creatorId) throw notFound('Модуль');
    return mod;
  }

  private async ownLesson(viewer: Viewer, lessonId: string) {
    const creatorId = requireCreator(viewer);
    const lesson = await this.db.courseLesson.findUnique({
      where: { id: lessonId },
      include: { course: { select: { creatorId: true } } },
    });
    if (!lesson || lesson.course.creatorId !== creatorId)
      throw notFound('Урок');
    return lesson;
  }

  private async assertOwnTier(
    creatorId: string,
    tierId: string | null | undefined,
  ) {
    if (!tierId) return;
    const tier = await this.db.tier.findUnique({ where: { id: tierId } });
    if (!tier || tier.creatorId !== creatorId) throw badRequest('invalid_tier');
  }
}

function clampLimit(raw: string | undefined, def: number, max: number) {
  return Math.min(Math.max(Number(raw) || def, 1), max);
}

function sameSet(a: string[], b: string[]) {
  if (a.length !== b.length || new Set(a).size !== a.length) return false;
  const set = new Set(b);
  return a.every((x) => set.has(x));
}

/** Тест для показа: ученику без верных ответов, автору с ними. */
function quizView(
  quiz: LessonQuiz,
  best: QuizBest | null,
  withAnswers: boolean,
): QuizView {
  return {
    passPercent: quiz.passPercent,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      text: q.text,
      multiple: q.multiple,
      options: q.options.map((o) =>
        withAnswers
          ? { id: o.id, text: o.text, correct: o.correct }
          : { id: o.id, text: o.text },
      ),
    })),
    best: best
      ? {
          scorePercent: best.scorePercent,
          passed: best.passed,
          at: best.at.toISOString(),
        }
      : null,
    attempts: best?.attempts ?? 0,
  };
}
