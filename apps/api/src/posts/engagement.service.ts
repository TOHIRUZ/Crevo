import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  CommentView,
  CreateCommentInput,
  PostStats,
  ReactionValue,
} from '@crevo/shared';
import { ApiError, notFound } from '../common/errors.js';
import { type Viewer, canViewPost } from '../domain/access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PostsService, loadPostStats } from './posts.service.js';

const commentSelect = {
  id: true,
  postId: true,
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
} as const;

type CommentRow = {
  id: string;
  postId: string;
  body: string;
  createdAt: Date;
  authorId: string;
  author: {
    id: string;
    displayName: string;
    creatorProfile: { id: string } | null;
  };
};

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
    return (await loadPostStats(this.db, [postId], viewer)).get(postId)!;
  }

  /** Комментарии по порядку: старые сверху, курсор для следующей страницы. */
  async list(
    viewer: Viewer | null,
    postId: string,
    cursor?: string,
    limitRaw?: string,
  ) {
    const post = await this.openPost(viewer, postId);
    const limit = Math.min(Math.max(Number(limitRaw) || 30, 1), 100);
    const rows = await this.db.comment.findMany({
      where: { postId },
      select: commentSelect,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map((c) => this.view(c, post.creatorId, viewer)),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  async create(
    viewer: Viewer,
    postId: string,
    input: CreateCommentInput,
  ): Promise<CommentView> {
    const post = await this.openPost(viewer, postId);
    const row = await this.db.comment.create({
      data: { postId, authorId: viewer.userId, body: input.body },
      select: commentSelect,
    });
    return this.view(row, post.creatorId, viewer);
  }

  async remove(viewer: Viewer, commentId: string) {
    const comment = await this.db.comment.findUnique({
      where: { id: commentId },
      include: { post: { select: { creatorId: true } } },
    });
    if (!comment || !this.canDelete(comment, comment.post.creatorId, viewer)) {
      throw notFound('Комментарий');
    }
    await this.db.comment.delete({ where: { id: comment.id } });
  }

  /** Пост, открытый зрителю. Неопубликованный для чужих не существует (404), закрытый даёт 403. */
  private async openPost(
    viewer: Viewer | null,
    postId: string,
    now = new Date(),
  ) {
    const post = await this.db.post.findUnique({
      where: { id: postId },
      include: { minTier: { select: { level: true } } },
    });
    const isOwner = post && viewer?.creatorProfileId === post.creatorId;
    if (!post || ((post.publishedAt > now || post.draft) && !isOwner)) {
      throw notFound('Пост');
    }
    const sub = await this.posts.viewerSubscription(viewer, post.creatorId);
    const access = canViewPost(
      viewer,
      { ...post, minTierLevel: post.minTier?.level },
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
    };
  }
}
