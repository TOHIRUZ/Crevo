import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { MAX_COURSE_POLLS, type PollInput, type PollView } from '@crevo/shared';
import { ApiError, badRequest, conflict, notFound } from '../common/errors.js';
import {
  type SubscriptionForAccess,
  type Viewer,
  canViewCourse,
  canViewPost,
} from '../domain/access.js';
import { requireCreator } from '../creators/creators.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const pollInclude = {
  options: { orderBy: { position: 'asc' } },
} as const;

type PollRow = {
  id: string;
  creatorId: string;
  postId: string | null;
  courseId: string | null;
  question: string;
  multiple: boolean;
  closesAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  options: { id: string; text: string; position: number }[];
};

const pollLocked = () =>
  new ApiError(
    HttpStatus.FORBIDDEN,
    'poll_locked',
    'Голосовать могут те, кому открыт пост или курс',
  );

export const isPollClosed = (
  p: { closesAt: Date | null; closedAt: Date | null },
  now = new Date(),
) => Boolean(p.closedAt) || (p.closesAt !== null && p.closesAt <= now);

/**
 * Опросы для страницы постов или курса: варианты, голоса и отметки зрителя.
 * Несколько запросов на весь список. hasAccess: может ли зритель голосовать по доступу к посту/курсу.
 * Счётчики видит автор, проголосовавший и все после закрытия; остальные получают null,
 * чтобы не голосовать за лидера. Кто за что голосовал, не отдаём никому.
 */
export async function loadPollViews(
  db: PrismaService,
  polls: PollRow[],
  viewer: Viewer | null,
  hasAccess: (poll: PollRow) => boolean,
  now = new Date(),
): Promise<PollView[]> {
  if (polls.length === 0) return [];
  const pollIds = polls.map((p) => p.id);
  const [counts, voters, mine] = await Promise.all([
    db.pollVote.groupBy({
      by: ['optionId'],
      where: { pollId: { in: pollIds } },
      _count: { _all: true },
    }),
    db.$queryRaw<{ pollId: string; n: bigint }[]>`
      SELECT "pollId", COUNT(DISTINCT "userId") AS n FROM "PollVote"
      WHERE "pollId" = ANY(${pollIds}) GROUP BY "pollId"`,
    viewer
      ? db.pollVote.findMany({
          where: { pollId: { in: pollIds }, userId: viewer.userId },
          select: { optionId: true },
        })
      : [],
  ]);
  const byOption = new Map(counts.map((c) => [c.optionId, c._count._all]));
  const votersByPoll = new Map(voters.map((v) => [v.pollId, Number(v.n)]));
  const myOptions = new Set(mine.map((m) => m.optionId));
  return polls.map((p) => {
    const closed = isPollClosed(p, now);
    const isOwner = viewer?.creatorProfileId === p.creatorId;
    const voted = p.options.some((o) => myOptions.has(o.id));
    const access = hasAccess(p);
    const showResults = access && (isOwner || voted || closed);
    return {
      id: p.id,
      postId: p.postId,
      courseId: p.courseId,
      question: p.question,
      multiple: p.multiple,
      options: p.options.map((o) => ({
        id: o.id,
        text: o.text,
        votes: showResults ? (byOption.get(o.id) ?? 0) : null,
        mine: myOptions.has(o.id),
      })),
      voters: showResults ? (votersByPoll.get(p.id) ?? 0) : null,
      closesAt: p.closesAt?.toISOString() ?? null,
      closed,
      canVote: Boolean(viewer) && access && !closed && !isOwner,
      canManage: isOwner,
      createdAt: p.createdAt.toISOString(),
    };
  });
}

/** Опросы постов страницы: postId → опрос. Для закрытых постов клиенту их не отдаём. */
export async function loadPostPolls(
  db: PrismaService,
  postIds: string[],
  viewer: Viewer | null,
): Promise<Map<string, PollView>> {
  if (postIds.length === 0) return new Map();
  const rows = await db.poll.findMany({
    where: { postId: { in: postIds } },
    include: pollInclude,
  });
  // Доступ к посту проверяет toPostView: закрытому посту опрос не достаётся.
  const views = await loadPollViews(db, rows, viewer, () => true);
  return new Map(views.map((v) => [v.postId!, v]));
}

/**
 * Опросы автора: в посте («что снять дальше», голосуют те, кому открыт пост)
 * и в курсе (голосуют ученики: те, кому открыт курс; пробный урок не в счёт).
 */
@Injectable()
export class PollsService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  /** Добавить или заменить опрос в своём посте. Заменить нельзя, если уже голосовали. */
  async setPostPoll(viewer: Viewer, postId: string, input: PollInput) {
    const creatorId = requireCreator(viewer);
    const post = await this.db.post.findUnique({
      where: { id: postId },
      select: { creatorId: true, poll: { select: { id: true } } },
    });
    if (!post || post.creatorId !== creatorId) throw notFound('Пост');
    this.assertClosesAt(input);
    const poll = await this.db.$transaction(async (tx) => {
      if (post.poll) {
        const votes = await tx.pollVote.count({
          where: { pollId: post.poll.id },
        });
        if (votes > 0) throw conflict('poll_has_votes');
        await tx.poll.delete({ where: { id: post.poll.id } });
      }
      return tx.poll.create({
        data: this.createData(creatorId, input, { postId }),
        include: pollInclude,
      });
    });
    return (await loadPollViews(this.db, [poll], viewer, () => true))[0];
  }

  async removePostPoll(viewer: Viewer, postId: string) {
    const creatorId = requireCreator(viewer);
    const post = await this.db.post.findUnique({
      where: { id: postId },
      select: { creatorId: true },
    });
    if (!post || post.creatorId !== creatorId) throw notFound('Пост');
    await this.db.poll.deleteMany({ where: { postId } });
  }

  /** Опросы курса, новые сверху. Без доступа к курсу: пустой список и locked. */
  async listCourse(viewer: Viewer | null, courseId: string) {
    const course = await this.visibleCourse(viewer, courseId);
    const access = await this.courseAccess(viewer, course);
    if (!access) return { items: [] as PollView[], locked: true };
    const rows = await this.db.poll.findMany({
      where: { courseId },
      include: pollInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return {
      items: await loadPollViews(this.db, rows, viewer, () => true),
      locked: false,
    };
  }

  async createCoursePoll(viewer: Viewer, courseId: string, input: PollInput) {
    const creatorId = requireCreator(viewer);
    const course = await this.db.course.findUnique({
      where: { id: courseId },
      select: { creatorId: true, _count: { select: { polls: true } } },
    });
    if (!course || course.creatorId !== creatorId) throw notFound('Курс');
    if (course._count.polls >= MAX_COURSE_POLLS)
      throw conflict('too_many_polls');
    this.assertClosesAt(input);
    const poll = await this.db.poll.create({
      data: this.createData(creatorId, input, { courseId }),
      include: pollInclude,
    });
    return (await loadPollViews(this.db, [poll], viewer, () => true))[0];
  }

  /**
   * Проголосовать или переголосовать, пока опрос открыт. Пустой список отзывает голос.
   * Автор за себя не голосует.
   */
  async vote(viewer: Viewer, pollId: string, optionIds: string[]) {
    const now = new Date();
    const poll = await this.openPoll(viewer, pollId, now);
    if (viewer.creatorProfileId === poll.creatorId)
      throw badRequest('poll_owner', 'Автор не голосует в своём опросе');
    if (isPollClosed(poll, now)) throw conflict('poll_closed');
    const chosen = [...new Set(optionIds)];
    const known = new Set(poll.options.map((o) => o.id));
    if (chosen.some((id) => !known.has(id)))
      throw badRequest('poll_option', 'Такого варианта нет в опросе');
    if (!poll.multiple && chosen.length > 1)
      throw badRequest('poll_single', 'В этом опросе один ответ');
    await this.db.$transaction([
      this.db.pollVote.deleteMany({
        where: { pollId, userId: viewer.userId },
      }),
      this.db.pollVote.createMany({
        data: chosen.map((optionId) => ({
          pollId,
          optionId,
          userId: viewer.userId,
        })),
      }),
    ]);
    return (await loadPollViews(this.db, [poll], viewer, () => true, now))[0];
  }

  async close(viewer: Viewer, pollId: string) {
    const poll = await this.ownPoll(viewer, pollId);
    const row = await this.db.poll.update({
      where: { id: poll.id },
      data: { closedAt: poll.closedAt ?? new Date() },
      include: pollInclude,
    });
    return (await loadPollViews(this.db, [row], viewer, () => true))[0];
  }

  async remove(viewer: Viewer, pollId: string) {
    const poll = await this.ownPoll(viewer, pollId);
    await this.db.poll.delete({ where: { id: poll.id } });
  }

  private createData(
    creatorId: string,
    input: PollInput,
    target: { postId: string } | { courseId: string },
  ) {
    return {
      creatorId,
      ...target,
      question: input.question,
      multiple: input.multiple,
      closesAt: input.closesAt,
      options: {
        create: input.options.map((text, position) => ({ text, position })),
      },
    };
  }

  private assertClosesAt(input: PollInput) {
    if (input.closesAt && input.closesAt.getTime() <= Date.now() + 60_000)
      throw badRequest('poll_closes_in_past', 'Время закрытия уже прошло');
  }

  private async ownPoll(viewer: Viewer, pollId: string) {
    const creatorId = requireCreator(viewer);
    const poll = await this.db.poll.findUnique({ where: { id: pollId } });
    if (!poll || poll.creatorId !== creatorId) throw notFound('Опрос');
    return poll;
  }

  /** Опрос, в котором зритель может голосовать по доступу к посту или курсу. */
  private async openPoll(viewer: Viewer, pollId: string, now: Date) {
    const poll = await this.db.poll.findUnique({
      where: { id: pollId },
      include: pollInclude,
    });
    if (!poll) throw notFound('Опрос');
    if (poll.postId) {
      const post = await this.db.post.findUniqueOrThrow({
        where: { id: poll.postId },
        include: {
          minTier: { select: { level: true } },
          purchases: {
            where: { userId: viewer.userId },
            select: { postId: true },
          },
        },
      });
      const isOwner = viewer.creatorProfileId === post.creatorId;
      if ((post.publishedAt > now || post.draft || post.hiddenAt) && !isOwner)
        throw notFound('Опрос');
      const access = canViewPost(
        viewer,
        {
          ...post,
          minTierLevel: post.minTier?.level,
          purchased: post.purchases.length > 0,
        },
        await this.subscription(viewer, post.creatorId),
        now,
      );
      if (!access.allowed) throw pollLocked();
    } else {
      const course = await this.visibleCourse(viewer, poll.courseId!);
      if (!(await this.courseAccess(viewer, course, now))) throw pollLocked();
    }
    return poll;
  }

  private async visibleCourse(viewer: Viewer | null, courseId: string) {
    const row = await this.db.course.findUnique({
      where: { id: courseId },
      include: {
        minTier: { select: { level: true } },
        creator: {
          select: { deletedAt: true, user: { select: { blockedAt: true } } },
        },
      },
    });
    if (!row) throw notFound('Курс');
    const isOwner = viewer?.creatorProfileId === row.creatorId;
    if (
      row.creator.deletedAt ||
      (!isOwner &&
        viewer?.role !== 'admin' &&
        (row.draft || row.hiddenAt || row.creator.user.blockedAt))
    )
      throw notFound('Курс');
    return row;
  }

  private async courseAccess(
    viewer: Viewer | null,
    course: {
      id: string;
      creatorId: string;
      access: 'free' | 'paid' | 'subscribers' | 'tier';
      minTier: { level: number } | null;
    },
    now = new Date(),
  ) {
    const purchased = viewer
      ? Boolean(
          await this.db.coursePurchase.findFirst({
            where: { userId: viewer.userId, courseId: course.id },
            select: { courseId: true },
          }),
        )
      : false;
    return canViewCourse(
      viewer,
      {
        creatorId: course.creatorId,
        access: course.access,
        minTierLevel: course.minTier?.level,
        purchased,
      },
      await this.subscription(viewer, course.creatorId),
      now,
    ).allowed;
  }

  private async subscription(
    viewer: Viewer | null,
    creatorId: string,
  ): Promise<SubscriptionForAccess | null> {
    if (!viewer) return null;
    const sub = await this.db.subscription.findUnique({
      where: {
        subscriberId_creatorId: { subscriberId: viewer.userId, creatorId },
      },
      include: { tier: { select: { level: true } } },
    });
    return sub
      ? {
          status: sub.status,
          currentPeriodEnd: sub.currentPeriodEnd,
          tierLevel: sub.tier.level,
        }
      : null;
  }
}
