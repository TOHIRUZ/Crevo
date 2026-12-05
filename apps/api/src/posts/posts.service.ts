import { Inject, Injectable } from '@nestjs/common';
import {
  type CreatePostInput,
  type PostView,
  type UpdatePostInput,
  validatePostTierRule,
} from '@crevo/shared';
import { badRequest, notFound } from '../common/errors.js';
import {
  type SubscriptionForAccess,
  type Viewer,
  canViewPost,
} from '../domain/access.js';
import { requireCreator } from '../creators/creators.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const postInclude = {
  minTier: { select: { id: true, title: true, level: true } },
} as const;

type PostRow = {
  id: string;
  creatorId: string;
  title: string;
  teaser: string;
  body: string;
  mediaUrls: string[];
  visibility: 'public' | 'subscribers' | 'tier';
  minTier: { id: string; title: string; level: number } | null;
  publishedAt: Date;
};

/**
 * Закрытый пост отдаём без body и mediaUrls, но с заголовком, превью и требуемым тарифом,
 * чтобы клиент показал экран «Оформите подписку».
 */
export function toPostView(
  post: PostRow,
  viewer: Viewer | null,
  sub: SubscriptionForAccess | null,
  now: Date,
): PostView {
  const access = canViewPost(
    viewer,
    { ...post, minTierLevel: post.minTier?.level },
    sub,
    now,
  );
  return {
    id: post.id,
    creatorId: post.creatorId,
    title: post.title,
    teaser: post.teaser,
    visibility: post.visibility,
    minTier: post.minTier,
    publishedAt: post.publishedAt.toISOString(),
    locked: !access.allowed,
    accessReason: access.reason,
    body: access.allowed ? post.body : null,
    mediaUrls: access.allowed ? post.mediaUrls : [],
  };
}

@Injectable()
export class PostsService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async create(viewer: Viewer, input: CreatePostInput) {
    const creatorId = requireCreator(viewer);
    await this.assertOwnTier(creatorId, input.minTierId);
    return this.db.post.create({
      data: { ...input, minTierId: input.minTierId ?? null, creatorId },
      include: postInclude,
    });
  }

  async update(viewer: Viewer, postId: string, input: UpdatePostInput) {
    const post = await this.ownPost(viewer, postId);
    // Проверяем итоговое состояние целиком, чтобы не получить tier без тарифа.
    const merged = {
      visibility: post.visibility,
      minTierId: post.minTierId,
      ...input,
    };
    if (!validatePostTierRule(merged)) {
      throw badRequest(
        'validation_error',
        'minTierId обязателен для visibility=tier и запрещён для остальных',
      );
    }
    await this.assertOwnTier(post.creatorId, merged.minTierId);
    return this.db.post.update({
      where: { id: post.id },
      data: { ...input, minTierId: merged.minTierId ?? null },
      include: postInclude,
    });
  }

  async remove(viewer: Viewer, postId: string) {
    const post = await this.ownPost(viewer, postId);
    await this.db.post.delete({ where: { id: post.id } });
  }

  async getOne(viewer: Viewer | null, postId: string, now = new Date()) {
    const post = await this.db.post.findUnique({
      where: { id: postId },
      include: postInclude,
    });
    const isOwner = post && viewer?.creatorProfileId === post.creatorId;
    if (!post || (post.publishedAt > now && !isOwner)) throw notFound('Пост');
    const sub = await this.viewerSubscription(viewer, post.creatorId);
    return toPostView(post, viewer, sub, now);
  }

  async listByCreator(
    viewer: Viewer | null,
    handle: string,
    cursor?: string,
    limitRaw?: string,
  ) {
    const creator = await this.db.creatorProfile.findUnique({
      where: { handle: handle.toLowerCase() },
    });
    if (!creator) throw notFound('Автор');
    const limit = Math.min(Math.max(Number(limitRaw) || 20, 1), 50);
    const now = new Date();
    const isOwner = viewer?.creatorProfileId === creator.id;
    const posts = await this.db.post.findMany({
      // Автор видит и отложенные посты, остальные только опубликованные.
      where: {
        creatorId: creator.id,
        ...(isOwner ? {} : { publishedAt: { lte: now } }),
      },
      include: postInclude,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const sub = await this.viewerSubscription(viewer, creator.id);
    const page = posts.slice(0, limit);
    return {
      items: page.map((p) => toPostView(p, viewer, sub, now)),
      nextCursor: posts.length > limit ? page[page.length - 1].id : null,
    };
  }

  private async viewerSubscription(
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

  private async ownPost(viewer: Viewer, postId: string) {
    const creatorId = requireCreator(viewer);
    const post = await this.db.post.findUnique({ where: { id: postId } });
    if (!post || post.creatorId !== creatorId) throw notFound('Пост');
    return post;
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
