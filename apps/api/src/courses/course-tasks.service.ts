// Домашние задания и тесты к урокам курса.
// Ученик сдаёт работу (текст и файлы), автор принимает её или возвращает на доработку.
// Тест проверяется сразу; попыток сколько угодно. Сданный тест и принятое задание отмечают урок пройденным.
import { Inject, Injectable } from '@nestjs/common';
import type {
  HomeworkStatus,
  QuizAttemptInput,
  QuizAttemptResult,
  ReviewHomeworkInput,
  StudioHomework,
  StudioHomeworkPage,
  SubmitHomeworkInput,
} from '@crevo/shared';
import { badRequest, conflict, notFound } from '../common/errors.js';
import { requireCreator } from '../creators/creators.service.js';
import type { Viewer } from '../domain/access.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CoursesService, parseQuiz } from './courses.service.js';
import { HomeworkFilesService } from './homework-files.service.js';

const studioInclude = {
  files: { orderBy: { position: 'asc' } },
  user: { select: { id: true, displayName: true } },
  lesson: { select: { id: true, title: true, homework: true } },
  course: { select: { id: true, title: true } },
} satisfies Prisma.HomeworkSubmissionInclude;

@Injectable()
export class CourseTasksService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(CoursesService) private readonly courses: CoursesService,
    @Inject(HomeworkFilesService)
    private readonly files: HomeworkFilesService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- Тест ----------

  async attemptQuiz(
    viewer: Viewer,
    lessonId: string,
    input: QuizAttemptInput,
    now = new Date(),
  ): Promise<QuizAttemptResult> {
    const { lesson, best } = await this.courses.openLesson(viewer, lessonId);
    const quiz = parseQuiz(lesson.quiz);
    if (!quiz) throw badRequest('no_quiz', 'В уроке нет теста');

    const results = quiz.questions.map((q) => {
      const valid = new Set(q.options.map((o) => o.id));
      const picked = new Set(
        (input.answers[q.id] ?? []).filter((id) => valid.has(id)),
      );
      const right = q.options.filter((o) => o.correct).map((o) => o.id);
      const correct =
        picked.size === right.length && right.every((id) => picked.has(id));
      return { questionId: q.id, correct };
    });
    const correct = results.filter((r) => r.correct).length;
    const total = results.length;
    const scorePercent = Math.round((correct * 100) / total);
    const passed = scorePercent >= quiz.passPercent;

    await this.db.quizAttempt.create({
      data: {
        lessonId,
        courseId: lesson.courseId,
        userId: viewer.userId,
        answers: input.answers,
        correct,
        total,
        scorePercent,
        passed,
        createdAt: now,
      },
    });
    if (passed) await this.courses.markCompleted(viewer.userId, lesson, now);

    const better =
      !best ||
      (passed && !best.passed) ||
      (passed === best.passed && scorePercent > best.scorePercent);
    const newBest = better
      ? { scorePercent, passed, at: now.toISOString() }
      : {
          scorePercent: best.scorePercent,
          passed: best.passed,
          at: best.at.toISOString(),
        };
    return {
      scorePercent,
      correct,
      total,
      passed,
      results,
      best: newBest,
      attempts: (best?.attempts ?? 0) + 1,
      lessonCompleted: passed,
    };
  }

  // ---------- Домашнее задание: ученик ----------

  /** Сдать или пересдать работу. Принятую работу менять нельзя. */
  async submitHomework(
    viewer: Viewer,
    lessonId: string,
    input: SubmitHomeworkInput,
    now = new Date(),
  ) {
    const { lesson } = await this.courses.openLesson(viewer, lessonId);
    if (!lesson.homework)
      throw badRequest('no_homework', 'В уроке нет домашнего задания');
    const prev = await this.db.homeworkSubmission.findUnique({
      where: { lessonId_userId: { lessonId, userId: viewer.userId } },
      include: { files: true },
    });
    if (prev?.status === 'accepted') throw conflict('homework_accepted');

    const fileIds = [...new Set(input.fileIds)];
    const files = fileIds.length
      ? await this.db.homeworkFile.findMany({ where: { id: { in: fileIds } } })
      : [];
    const usable = files.filter(
      (f) =>
        f.userId === viewer.userId &&
        f.uploaded &&
        (f.submissionId === null || f.submissionId === prev?.id),
    );
    if (usable.length !== fileIds.length)
      throw badRequest('invalid_files', 'Файл не найден или ещё не загружен');
    const dropped = (prev?.files ?? []).filter((f) => !fileIds.includes(f.id));

    const saved = await this.db.$transaction(async (tx) => {
      const sub = await tx.homeworkSubmission.upsert({
        where: { lessonId_userId: { lessonId, userId: viewer.userId } },
        create: {
          lessonId,
          courseId: lesson.courseId,
          userId: viewer.userId,
          text: input.text,
          submittedAt: now,
        },
        update: { text: input.text, status: 'submitted', submittedAt: now },
      });
      if (dropped.length)
        await tx.homeworkFile.deleteMany({
          where: { id: { in: dropped.map((f) => f.id) } },
        });
      for (const [position, id] of fileIds.entries())
        await tx.homeworkFile.update({
          where: { id },
          data: { submissionId: sub.id, position },
        });
      return tx.homeworkSubmission.findUniqueOrThrow({
        where: { id: sub.id },
        include: { files: { orderBy: { position: 'asc' } } },
      });
    });
    await this.files.purge(dropped);
    return this.courses.submissionView(saved);
  }

  // ---------- Домашнее задание: автор ----------

  async studioList(
    viewer: Viewer,
    opts: { status?: string; courseId?: string; cursor?: string },
  ): Promise<StudioHomeworkPage> {
    const creatorId = requireCreator(viewer);
    const status = (['submitted', 'accepted', 'returned'] as const).find(
      (s) => s === opts.status,
    );
    const limit = 30;
    const rows = await this.db.homeworkSubmission.findMany({
      where: {
        course: { creatorId },
        ...(status ? { status } : {}),
        ...(opts.courseId ? { courseId: opts.courseId } : {}),
      },
      include: studioInclude,
      // Ждущие проверки: сначала самые старые, чтобы никто не ждал долго. Остальные: свежие сверху.
      orderBy: [
        { submittedAt: status === 'submitted' ? 'asc' : 'desc' },
        { id: 'asc' },
      ],
      take: limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    });
    const pending = await this.db.homeworkSubmission.count({
      where: { course: { creatorId }, status: 'submitted' },
    });
    const page = rows.slice(0, limit);
    return {
      items: await Promise.all(page.map((r) => this.studioView(r))),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
      pending,
    };
  }

  async review(
    viewer: Viewer,
    submissionId: string,
    input: ReviewHomeworkInput,
    now = new Date(),
  ): Promise<StudioHomework> {
    const creatorId = requireCreator(viewer);
    const sub = await this.db.homeworkSubmission.findUnique({
      where: { id: submissionId },
      include: { course: { select: { creatorId: true } } },
    });
    if (!sub || sub.course.creatorId !== creatorId)
      throw notFound('Домашнее задание');
    const saved = await this.db.homeworkSubmission.update({
      where: { id: sub.id },
      data: {
        status: input.status,
        feedback: input.feedback || null,
        reviewedAt: now,
      },
      include: studioInclude,
    });
    if (input.status === 'accepted')
      await this.courses.markCompleted(
        sub.userId,
        { id: sub.lessonId, courseId: sub.courseId },
        now,
      );
    if (sub.status !== input.status || sub.feedback !== saved.feedback)
      this.notifications.homeworkReviewedSoon({
        toUserId: sub.userId,
        lessonId: sub.lessonId,
        lessonTitle: saved.lesson.title,
        status: input.status as Exclude<HomeworkStatus, 'submitted'>,
      });
    return this.studioView(saved);
  }

  private async studioView(
    r: Prisma.HomeworkSubmissionGetPayload<{ include: typeof studioInclude }>,
  ): Promise<StudioHomework> {
    return {
      ...(await this.courses.submissionView(r)),
      student: r.user,
      lesson: {
        id: r.lesson.id,
        title: r.lesson.title,
        homework: r.lesson.homework ?? '',
      },
      course: r.course,
    };
  }
}
