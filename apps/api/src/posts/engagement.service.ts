import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  CommentLikeState,
  CommentView,
  CreateCommentInput,
  PostStats,
  ReactionValue,
} from '@crevo/shared';
import { ApiError, notFound } from '../common/errors.js';
import { type Viewer, canViewPost } from '../domain/access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PostsService, loadPostStats } from './posts.service.js';

const commentSelect = {
  id: true,
  postId: true,
  parentId: true,
  body: true,
  createdAt: true,
  authorId: true,
  author: {
    select: {
      id: true,
      displayName: true,
      creatorProfile: { select: { id: true } },
    },
  },
  _count: { select: { replies: true, likes: true } },
} as const;

type CommentRow = {
  id: string;
  postId: string;
  parentId: string | null;
  body: string;
  createdAt: Date;
  authorId: string;
  author: {
    id: string;
    displayName: string;
    creatorProfile: { id: string } | null;
  };
  _count: { replies: number; likes: number };
};

/** Кто из нужных людей лайкнул комментарии страницы: зритель и автор поста. */
type LikeMarks = { mine: Set<string>; byPostAuthor: Set<string> };

/** Пост закрыт для зрителя: оценивать и комментировать могут только те, кому он открыт. */
const postLocked = () =>
  new ApiError(
    HttpStatus.FORBIDDEN,
    'post_locked',
    'Оценки и комментарии доступны тем, кому открыт пост',
  );

/**
 * Лайки, дизлайки и комментарии к постам.
 * Правило: участвует тот, кому открыт пост (публичный пост: любой вошедший; иначе подписчик
 * нужного тарифа, автор поста или админ). Удалить комментарий может его автор, автор поста и админ.
 */
@Injectable()
export class EngagementService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PostsService) private readonly posts: PostsService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  async setReaction(
    viewer: Viewer,
    postId: string,
    value: ReactionValue | null,
  ): Promise<PostStats> {
    await this.openPost(viewer, postId);
    const key = { postId_userId: { postId, userId: viewer.userId } };
    if (value === null) {
      await this.db.postReaction.deleteMany({
        where: { postId, userId: viewer.userId },
      });
    } else {
      await this.db.postReaction.upsert({
        where: key,
        create: { postId, userId: viewer.userId, value },
        update: { value },
      });
    }
    return (await loadPostStats(this.db, [postId], viewer, false)).get(postId)!;
  }

  /** Комментарии верхнего уровня по порядку (старые сверху) со счётчиком ответов. */
  async list(
    viewer: Viewer | null,
    postId: string,
    cursor?: string,
    limitRaw?: string,
  ) {
    const post = await this.openPost(viewer, postId);
    return this.page(
      viewer,
      post.creatorId,
      { postId, parentId: null },
      cursor,
      limitRaw,
      30,
    );
  }

  /** Ответы в ветке комментария, по порядку. */
  async replies(
    viewer: Viewer | null,
    commentId: string,
    cursor?: string,
    limitRaw?: string,
  ) {
    const parent = await this.db.comment.findUnique({
      where: { id: commentId },
      select: { postId: true },
    });
    if (!parent) throw notFound('Комментарий');
    const post = await this.openPost(viewer, parent.postId);
    return this.page(
      viewer,
      post.creatorId,
      { parentId: commentId },
      cursor,
      limitRaw,
      50,
    );
  }

  private async page(
    viewer: Viewer | null,
    postCreatorId: string,
    where: { postId?: string; parentId: string | null },
    cursor: string | undefined,
    limitRaw: string | undefined,
    defaultLimit: number,
  ) {
    const limit = Math.min(Math.max(Number(limitRaw) || defaultLimit, 1), 100);
    const rows = await this.db.comment.findMany({
      where,
      select: commentSelect,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    const marks = await this.likeMarks(
      page.map((c) => c.id),
      viewer,
      postCreatorId,
    );
    return {
      items: page.map((c) => this.view(c, postCreatorId, viewer, marks)),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  async create(
    viewer: Viewer,
    postId: string,
    input: CreateCommentInput,
  ): Promise<CommentView> {
    const post = await this.openPost(viewer, postId);
    let parent: { id: string; authorId: string } | null = null;
    let replyTo: string | null = null;
    if (input.parentId) {
      const target = await this.db.comment.findUnique({
        where: { id: input.parentId },
        select: { id: true, postId: true, parentId: true, authorId: true },
      });
      if (!target || target.postId !== postId) throw notFound('Комментарий');
      // Ответ на ответ: в ту же ветку, к комментарию верхнего уровня.
      parent = target.parentId
        ? await this.db.comment.findUniqueOrThrow({
            where: { id: target.parentId },
            select: { id: true, authorId: true },
          })
        : target;
      // Пуш получает тот, кому отвечали (автор ответа или комментария), если это не сам зритель.
      if (target.authorId !== viewer.userId) replyTo = target.authorId;
    }
    const row = await this.db.comment.create({
      data: {
        postId,
        authorId: viewer.userId,
        body: input.body,
        parentId: parent?.id ?? null,
      },
      select: commentSelect,
    });
    if (replyTo) {
      this.notifications.replySoon({
        toUserId: replyTo,
        fromName: row.author.displayName,
        postId,
        commentId: parent!.id,
        body: input.body,
      });
    }
    return this.view(row, post.creatorId, viewer, {
      mine: new Set(),
      byPostAuthor: new Set(),
    });
  }

  async remove(viewer: Viewer, commentId: string) {
    const comment = await this.db.comment.findUnique({
      where: { id: commentId },
      include: { post: { select: { creatorId: true } } },
    });
    if (!comment || !this.canDelete(comment, comment.post.creatorId, viewer)) {
      throw notFound('Комментарий');
    }
    // Ответы удаляются вместе с комментарием (onDelete: Cascade).
    await this.db.comment.delete({ where: { id: comment.id } });
  }

  /** Лайк комментария: могут все, кому открыт пост. */
  async setLike(
    viewer: Viewer,
    commentId: string,
    liked: boolean,
  ): Promise<CommentLikeState> {
    const comment = await this.db.comment.findUnique({
      where: { id: commentId },
      select: { id: true, postId: true },
    });
    if (!comment) throw notFound('Комментарий');
    const post = await this.openPost(viewer, comment.postId);
    if (liked) {
      await this.db.commentLike.upsert({
        where: { commentId_userId: { commentId, userId: viewer.userId } },
        create: { commentId, userId: viewer.userId },
        update: {},
      });
    } else {
      await this.db.commentLike.deleteMany({
        where: { commentId, userId: viewer.userId },
      });
    }
    const [likes, marks] = await Promise.all([
      this.db.commentLike.count({ where: { commentId } }),
      this.likeMarks([commentId], viewer, post.creatorId),
    ]);
    return {
      likes,
      likedByMe: marks.mine.has(commentId),
      likedByPostAuthor: marks.byPostAuthor.has(commentId),
    };
  }

  private async likeMarks(
    commentIds: string[],
    viewer: Viewer | null,
    postCreatorId: string,
  ): Promise<LikeMarks> {
    if (commentIds.length === 0)
      return { mine: new Set(), byPostAuthor: new Set() };
    const creator = await this.db.creatorProfile.findUnique({
      where: { id: postCreatorId },
      select: { userId: true },
    });
    const userIds = [viewer?.userId, creator?.userId].filter((x): x is string =>
      Boolean(x),
    );
    const likes = userIds.length
      ? await this.db.commentLike.findMany({
          where: { commentId: { in: commentIds }, userId: { in: userIds } },
          select: { commentId: true, userId: true },
        })
      : [];
    return {
      mine: new Set(
        likes
          .filter((l) => l.userId === viewer?.userId)
          .map((l) => l.commentId),
      ),
      byPostAuthor: new Set(
        likes
          .filter((l) => l.userId === creator?.userId)
          .map((l) => l.commentId),
      ),
    };
  }

  /** Пост, открытый зрителю. Неопубликованный для чужих не существует (404), закрытый даёт 403. */
  async openPost(viewer: Viewer | null, postId: string, now = new Date()) {
    const post = await this.db.post.findUnique({
      where: { id: postId },
      include: { minTier: { select: { level: true } } },
    });
    const isOwner = post && viewer?.creatorProfileId === post.creatorId;
    if (
      !post ||
      ((post.publishedAt > now || post.draft || post.hiddenAt) && !isOwner)
    ) {
      throw notFound('Пост');
    }
    const sub = await this.posts.viewerSubscription(viewer, post.creatorId);
    const bought = await this.posts.purchasedIds(viewer, [post.id]);
    const access = canViewPost(
      viewer,
      {
        ...post,
        minTierLevel: post.minTier?.level,
        purchased: bought.has(post.id),
      },
      sub,
      now,
    );
    if (!access.allowed) throw postLocked();
    return post;
  }

  private canDelete(
    comment: { authorId: string },
    postCreatorId: string,
    viewer: Viewer | null,
  ) {
    if (!viewer) return false;
    return (
      comment.authorId === viewer.userId ||
      viewer.creatorProfileId === postCreatorId ||
      viewer.role === 'admin'
    );
  }

  private view(
    c: CommentRow,
    postCreatorId: string,
    viewer: Viewer | null,
    marks: LikeMarks,
  ): CommentView {
    return {
      id: c.id,
      postId: c.postId,
      body: c.body,
      createdAt: c.createdAt.toISOString(),
      author: {
        id: c.author.id,
        displayName: c.author.displayName,
        isPostAuthor: c.author.creatorProfile?.id === postCreatorId,
      },
      canDelete: this.canDelete(c, postCreatorId, viewer),
      parentId: c.parentId,
      replyCount: c._count.replies,
      likes: c._count.likes,
      likedByMe: marks.mine.has(c.id),
      likedByPostAuthor: marks.byPostAuthor.has(c.id),
    };
  }
}
