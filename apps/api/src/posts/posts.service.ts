import { Inject, Injectable } from '@nestjs/common';
import {
  type CreatePostInput,
  type MediaView,
  type PostStats,
  type PostView,
  type UpdatePostInput,
  validatePostTierRule,
} from '@crevo/shared';
import { badRequest, notFound } from '../common/errors.js';
import {
  type SubscriptionForAccess,
  type Viewer,
  canViewPost,
  isSubscriptionEntitled,
} from '../domain/access.js';
import { requireCreator } from '../creators/creators.service.js';
import type { Media } from '../generated/prisma/client.js';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const postInclude = {
  minTier: { select: { id: true, title: true, level: true } },
  media: { orderBy: { position: 'asc' } },
} as const;

type PostRow = {
  id: string;
  creatorId: string;
  title: string;
  teaser: string;
  body: string;
  draft: boolean;
  media: Pick<Media, 'kind'>[];
  visibility: 'public' | 'subscribers' | 'tier';
  minTier: { id: string; title: string; level: number } | null;
  publishedAt: Date;
};

/**
 * Закрытый пост отдаём без body и media, но с заголовком, превью, счётчиком вложений
 * и требуемым тарифом, чтобы клиент показал экран «Оформите подписку».
 * signMedia вызывается только при открытом доступе: подписанные ссылки получают лишь те, кому можно.
 */
export async function toPostView<P extends PostRow>(
  post: P,
  viewer: Viewer | null,
  sub: SubscriptionForAccess | null,
  now: Date,
  signMedia: (media: P['media']) => Promise<MediaView[]>,
  stats: PostStats = EMPTY_STATS,
): Promise<PostView> {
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
    draft: post.draft,
    body: access.allowed ? post.body : null,
    media: access.allowed ? await signMedia(post.media) : [],
    mediaCount: {
      image: post.media.filter((m) => m.kind === 'image').length,
      video: post.media.filter((m) => m.kind === 'video').length,
    },
    stats,
  };
}

const EMPTY_STATS: PostStats = {
  likes: 0,
  dislikes: 0,
  comments: 0,
  myReaction: null,
};

/**
 * Лайки, дизлайки, число комментариев и оценка зрителя для страницы постов: три запроса на всю страницу.
 */
export async function loadPostStats(
  db: PrismaService,
  postIds: string[],
  viewer: Viewer | null,
): Promise<Map<string, PostStats>> {
  const result = new Map<string, PostStats>(
    postIds.map((id) => [id, { ...EMPTY_STATS }]),
  );
  if (postIds.length === 0) return result;
  const [reactions, comments, mine] = await Promise.all([
    db.postReaction.groupBy({
      by: ['postId', 'value'],
      where: { postId: { in: postIds } },
      _count: { _all: true },
    }),
    db.comment.groupBy({
      by: ['postId'],
      where: { postId: { in: postIds } },
      _count: { _all: true },
    }),
    viewer
      ? db.postReaction.findMany({
          where: { postId: { in: postIds }, userId: viewer.userId },
          select: { postId: true, value: true },
        })
      : [],
  ]);
  for (const r of reactions) {
    const s = result.get(r.postId)!;
    if (r.value === 'like') s.likes = r._count._all;
    else s.dislikes = r._count._all;
  }
  for (const c of comments) result.get(c.postId)!.comments = c._count._all;
  for (const m of mine) result.get(m.postId)!.myReaction = m.value;
  return result;
}

/** Автор в ответе с постом: для ссылки на его страницу. */
const creatorRefSelect = {
  id: true,
  handle: true,
  displayName: true,
  avatarUrl: true,
} as const;

@Injectable()
export class PostsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(MediaService) private readonly media: MediaService,
  ) {}

  private signMedia = (items: Media[]) =>
    Promise.all(items.map((m) => this.media.view(m)));

  /** Пост для автора: всё открыто, ссылки на файлы подписаны. */
  private async ownerView(postId: string, viewer: Viewer) {
    const post = await this.db.post.findUniqueOrThrow({
      where: { id: postId },
      include: postInclude,
    });
    const stats = await loadPostStats(this.db, [post.id], viewer);
    return toPostView(
      post,
      viewer,
      null,
      new Date(),
      this.signMedia,
      stats.get(post.id),
    );
  }

  async create(viewer: Viewer, input: CreatePostInput) {
    const creatorId = requireCreator(viewer);
    await this.assertOwnTier(creatorId, input.minTierId);
    const { mediaIds, ...data } = input;
    const post = await this.db.$transaction(async (tx) => {
      const created = await tx.post.create({
        data: { ...data, minTierId: data.minTierId ?? null, creatorId },
      });
      await this.media.attach(tx, creatorId, created.id, mediaIds);
      return created;
    });
    return this.ownerView(post.id, viewer);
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
    const { mediaIds, ...data } = input;
    const dropped = await this.db.$transaction(async (tx) => {
      await tx.post.update({
        where: { id: post.id },
        data: { ...data, minTierId: merged.minTierId ?? null },
      });
      return mediaIds
        ? this.media.attach(tx, post.creatorId, post.id, mediaIds)
        : [];
    });
    await this.media.purge(dropped);
    return this.ownerView(post.id, viewer);
  }

  async remove(viewer: Viewer, postId: string) {
    const post = await this.ownPost(viewer, postId);
    const media = await this.db.$transaction(async (tx) => {
      const items = await tx.media.findMany({ where: { postId: post.id } });
      await tx.media.deleteMany({ where: { postId: post.id } });
      await tx.post.delete({ where: { id: post.id } });
      return items;
    });
    await this.media.purge(media);
  }

  async getOne(viewer: Viewer | null, postId: string, now = new Date()) {
    const post = await this.db.post.findUnique({
      where: { id: postId },
      include: { ...postInclude, creator: { select: creatorRefSelect } },
    });
    const isOwner = post && viewer?.creatorProfileId === post.creatorId;
    if (!post || ((post.publishedAt > now || post.draft) && !isOwner)) {
      throw notFound('Пост');
    }
    const [sub, stats] = await Promise.all([
      this.viewerSubscription(viewer, post.creatorId),
      loadPostStats(this.db, [post.id], viewer),
    ]);
    // Автор нужен экрану поста в приложении (шапка со ссылкой на страницу автора).
    return {
      ...(await toPostView(
        post,
        viewer,
        sub,
        now,
        this.signMedia,
        stats.get(post.id),
      )),
      creator: post.creator,
    };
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
    if (!creator || creator.deletedAt) throw notFound('Автор');
    const limit = Math.min(Math.max(Number(limitRaw) || 20, 1), 50);
    const now = new Date();
    const isOwner = viewer?.creatorProfileId === creator.id;
    const posts = await this.db.post.findMany({
      // Автор видит черновики и отложенные посты, остальные только опубликованные.
      where: {
        creatorId: creator.id,
        ...(isOwner ? {} : { publishedAt: { lte: now }, draft: false }),
      },
      include: postInclude,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = posts.slice(0, limit);
    const [sub, stats] = await Promise.all([
      this.viewerSubscription(viewer, creator.id),
      loadPostStats(
        this.db,
        page.map((p) => p.id),
        viewer,
      ),
    ]);
    return {
      items: await Promise.all(
        page.map((p) =>
          toPostView(p, viewer, sub, now, this.signMedia, stats.get(p.id)),
        ),
      ),
      nextCursor: posts.length > limit ? page[page.length - 1].id : null,
    };
  }

  /**
   * Лента подписчика: опубликованные посты авторов с действующей подпиской.
   * Посты выше тарифа подписчика приходят закрытыми (заголовок и превью), чтобы предложить повышение.
   * ДОГАДКА: истёкшие подписки в ленту не попадают; собственные посты автора тоже не показываем.
   */
  async feed(viewer: Viewer, cursor?: string, limitRaw?: string) {
    const limit = Math.min(Math.max(Number(limitRaw) || 20, 1), 50);
    const now = new Date();
    const subs = await this.db.subscription.findMany({
      where: { subscriberId: viewer.userId, status: { not: 'expired' } },
      include: { tier: { select: { level: true } } },
    });
    const byCreator = new Map<string, SubscriptionForAccess>();
    for (const sub of subs) {
      const access = {
        status: sub.status,
        currentPeriodEnd: sub.currentPeriodEnd,
        tierLevel: sub.tier.level,
      };
      if (isSubscriptionEntitled(access, now))
        byCreator.set(sub.creatorId, access);
    }
    if (byCreator.size === 0) return { items: [], nextCursor: null };
    const posts = await this.db.post.findMany({
      where: {
        creatorId: { in: [...byCreator.keys()] },
        publishedAt: { lte: now },
        draft: false,
      },
      include: {
        ...postInclude,
        creator: { select: creatorRefSelect },
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = posts.slice(0, limit);
    const stats = await loadPostStats(
      this.db,
      page.map((p) => p.id),
      viewer,
    );
    return {
      items: await Promise.all(
        page.map(async (p) => ({
          ...(await toPostView(
            p,
            viewer,
            byCreator.get(p.creatorId) ?? null,
            now,
            this.signMedia,
            stats.get(p.id),
          )),
          creator: p.creator,
        })),
      ),
      nextCursor: posts.length > limit ? page[page.length - 1].id : null,
    };
  }

  async viewerSubscription(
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
