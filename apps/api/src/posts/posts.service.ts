import { Inject, Injectable } from '@nestjs/common';
import {
  type CreatePostInput,
  type MediaView,
  type PostKindFilter,
  type PollView,
  type PostStats,
  type PostView,
  type UpdatePostInput,
  validatePostTierRule,
  priceRule,
  priceRuleError,
} from '@crevo/shared';
import { badRequest, notFound } from '../common/errors.js';
import {
  type SubscriptionForAccess,
  type Viewer,
  canViewPost,
  isSubscriptionEntitled,
} from '../domain/access.js';
import { requireCreator } from '../creators/creators.service.js';
import type {
  ImageLayout,
  Media,
  PostEmbed,
  Prisma,
} from '../generated/prisma/client.js';
import { MediaService } from '../media/media.service.js';
import { embedView, parseEmbeds, replaceEmbeds } from './embeds.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { loadPostPolls } from '../polls/polls.service.js';

export const postInclude = {
  minTier: { select: { id: true, title: true, level: true } },
  media: { orderBy: { position: 'asc' } },
  embeds: { orderBy: { position: 'asc' } },
  cover: true,
} as const;

type PostRow = {
  id: string;
  creatorId: string;
  title: string;
  teaser: string;
  body: string;
  draft: boolean;
  media: Pick<Media, 'kind' | 'durationSec'>[];
  visibility: 'public' | 'subscribers' | 'tier';
  minTier: { id: string; title: string; level: number } | null;
  publishedAt: Date;
  priceTiyin?: number | null;
  /** Обложка: тот же тип файла, что и в media. */
  cover?: unknown;
  embeds?: PostEmbed[];
  imageLayout?: ImageLayout;
  slideSec?: number;
};

const isVideoEmbed = (e: PostEmbed) => e.provider !== 'link';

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
  loaded: LoadedPostStats = EMPTY_STATS,
): Promise<PostView> {
  const { poll, ...stats } = loaded;
  const access = canViewPost(
    viewer,
    {
      ...post,
      minTierLevel: post.minTier?.level,
      purchased: stats.purchased,
    },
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
    priceTiyin: post.priceTiyin ?? null,
    locked: !access.allowed,
    accessReason: access.reason,
    draft: post.draft,
    body: access.allowed ? post.body : null,
    media: access.allowed ? await signMedia(post.media) : [],
    embeds: access.allowed ? (post.embeds ?? []).map(embedView) : [],
    mediaCount: {
      image: post.media.filter((m) => m.kind === 'image').length,
      video: post.media.filter((m) => m.kind === 'video').length,
      audio: post.media.filter((m) => m.kind === 'audio').length,
      file: post.media.filter((m) => m.kind === 'file').length,
      embed: (post.embeds ?? []).filter(isVideoEmbed).length,
      link: (post.embeds ?? []).filter((e) => !isVideoEmbed(e)).length,
    },
    imageLayout: post.imageLayout ?? 'gallery',
    slideSec: post.slideSec ?? 5,
    videoDurationSec:
      post.media.find((m) => m.kind === 'video')?.durationSec ?? null,
    // Обложку автор выкладывает для всех: подписываем ссылку и без доступа к посту.
    cover: post.cover
      ? ((await signMedia([post.cover] as P['media']))[0] ?? null)
      : null,
    stats,
    poll: access.allowed ? (poll ?? null) : null,
    hasPoll: Boolean(poll),
  };
}

/** Счётчики поста и его опрос (опрос отдаётся только тем, кому открыт пост). */
export type LoadedPostStats = PostStats & { poll?: PollView };

const EMPTY_STATS: PostStats = {
  likes: 0,
  dislikes: 0,
  comments: 0,
  myReaction: null,
  views: 0,
  myProgress: null,
  inWatchLater: false,
  purchased: false,
};

/**
 * Счётчики и отметки зрителя для страницы постов: лайки, дизлайки, комментарии, просмотры,
 * его оценка, прогресс просмотра и «Смотреть позже». Несколько запросов на всю страницу, не на пост.
 */
export async function loadPostStats(
  db: PrismaService,
  postIds: string[],
  viewer: Viewer | null,
  withPolls = true,
): Promise<Map<string, LoadedPostStats>> {
  const result = new Map<string, LoadedPostStats>(
    postIds.map((id) => [id, { ...EMPTY_STATS }]),
  );
  if (postIds.length === 0) return result;
  const [reactions, comments, mine, views, progress, later, bought, polls] =
    await Promise.all([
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
      db.watchProgress.groupBy({
        by: ['postId'],
        where: { postId: { in: postIds } },
        _count: { _all: true },
      }),
      viewer
        ? db.watchProgress.findMany({
            where: { postId: { in: postIds }, userId: viewer.userId },
            select: {
              postId: true,
              positionSec: true,
              durationSec: true,
              completed: true,
            },
          })
        : [],
      viewer
        ? db.watchLater.findMany({
            where: { postId: { in: postIds }, userId: viewer.userId },
            select: { postId: true },
          })
        : [],
      viewer
        ? db.postPurchase.findMany({
            where: { postId: { in: postIds }, userId: viewer.userId },
            select: { postId: true },
          })
        : [],
      withPolls
        ? loadPostPolls(db, postIds, viewer)
        : new Map<string, PollView>(),
    ]);
  for (const [postId, poll] of polls) result.get(postId)!.poll = poll;
  for (const r of reactions) {
    const s = result.get(r.postId)!;
    if (r.value === 'like') s.likes = r._count._all;
    else s.dislikes = r._count._all;
  }
  for (const c of comments) result.get(c.postId)!.comments = c._count._all;
  for (const m of mine) result.get(m.postId)!.myReaction = m.value;
  for (const v of views) result.get(v.postId)!.views = v._count._all;
  for (const { postId, ...p } of progress) result.get(postId)!.myProgress = p;
  for (const l of later) result.get(l.postId)!.inWatchLater = true;
  for (const b of bought) result.get(b.postId)!.purchased = true;
  return result;
}

/** Автор в ответе с постом: для ссылки на его страницу. */
export const creatorRefSelect = {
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
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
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
    const { mediaIds, coverMediaId, embeds: embedsInput, ...data } = input;
    const embeds = parseEmbeds(embedsInput);
    const post = await this.db.$transaction(async (tx) => {
      const created = await tx.post.create({
        data: { ...data, minTierId: data.minTierId ?? null, creatorId },
      });
      await this.media.attach(tx, creatorId, created.id, mediaIds);
      await replaceEmbeds(tx, created.id, embeds);
      if (coverMediaId)
        await this.media.setCover(tx, creatorId, created.id, coverMediaId);
      return created;
    });
    // Уже опубликован (не черновик и не отложен): уведомляем подписчиков. Отложенные разошлёт таймер.
    this.notifications.dispatchSoon(post.id);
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
    if (
      !priceRule({
        visibility: merged.visibility,
        priceTiyin:
          input.priceTiyin === undefined ? post.priceTiyin : input.priceTiyin,
      })
    )
      throw badRequest('validation_error', priceRuleError.message);
    if (!validatePostTierRule(merged)) {
      throw badRequest(
        'validation_error',
        'minTierId обязателен для visibility=tier и запрещён для остальных',
      );
    }
    await this.assertOwnTier(post.creatorId, merged.minTierId);
    const { mediaIds, coverMediaId, embeds: embedsInput, ...data } = input;
    const embeds = embedsInput && parseEmbeds(embedsInput);
    const dropped = await this.db.$transaction(async (tx) => {
      await tx.post.update({
        where: { id: post.id },
        data: { ...data, minTierId: merged.minTierId ?? null },
      });
      if (embeds) await replaceEmbeds(tx, post.id, embeds);
      const media = mediaIds
        ? await this.media.attach(tx, post.creatorId, post.id, mediaIds)
        : [];
      const cover =
        coverMediaId === undefined
          ? []
          : await this.media.setCover(
              tx,
              post.creatorId,
              post.id,
              coverMediaId,
            );
      return [...media, ...cover];
    });
    await this.media.purge(dropped);
    // Черновик стал публикацией: уведомляем (повторно пост не разошлётся, см. Post.notifiedAt).
    this.notifications.dispatchSoon(post.id);
    return this.ownerView(post.id, viewer);
  }

  async remove(viewer: Viewer, postId: string) {
    const post = await this.ownPost(viewer, postId);
    const media = await this.db.$transaction(async (tx) => {
      const items = await tx.media.findMany({
        where: {
          OR: [
            { postId: post.id },
            ...(post.coverMediaId ? [{ id: post.coverMediaId }] : []),
          ],
        },
      });
      await tx.media.deleteMany({
        where: { id: { in: items.map((m) => m.id) } },
      });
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
    if (
      !post ||
      ((post.publishedAt > now || post.draft || post.hiddenAt) && !isOwner)
    ) {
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
        ...(isOwner
          ? {}
          : { publishedAt: { lte: now }, draft: false, hiddenAt: null }),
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
        hiddenAt: null,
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

  /** Опубликованный пост действующего автора: то, что видят все, кроме самого автора. */
  static published(now: Date): Prisma.PostWhereInput {
    return {
      publishedAt: { lte: now },
      draft: false,
      hiddenAt: null,
      creator: { deletedAt: null },
    };
  }

  static kindFilter(kind?: PostKindFilter): Prisma.PostWhereInput {
    switch (kind) {
      // Видео: загруженное или по ссылке (YouTube, Vimeo, Rutube).
      case 'video':
        return {
          OR: [
            { media: { some: { kind: 'video' } } },
            { embeds: { some: { provider: { not: 'link' } } } },
          ],
        };
      case 'photo':
        return {
          media: { some: { kind: 'image' }, none: { kind: 'video' } },
          embeds: { none: { provider: { not: 'link' } } },
        };
      // Аудио: подкасты и музыка без видео.
      case 'audio':
        return {
          media: { some: { kind: 'audio' }, none: { kind: 'video' } },
          embeds: { none: { provider: { not: 'link' } } },
        };
      case 'text':
        return {
          media: { none: { kind: { not: 'file' } } },
          embeds: { none: { provider: { not: 'link' } } },
        };
      default:
        return {};
    }
  }

  /**
   * Посты разных авторов для зрителя: доступ считается по его подписке на каждого автора,
   * закрытые приходят без содержимого. Счётчики и подписки грузятся пачкой на всю страницу.
   */
  async renderMany<
    P extends PostRow & {
      media: Media[];
      creator: {
        id: string;
        handle: string;
        displayName: string;
        avatarUrl: string | null;
      };
    },
  >(viewer: Viewer | null, posts: P[], now = new Date()) {
    const creatorIds = [...new Set(posts.map((p) => p.creatorId))];
    const [subs, stats] = await Promise.all([
      viewer && creatorIds.length
        ? this.db.subscription.findMany({
            where: {
              subscriberId: viewer.userId,
              creatorId: { in: creatorIds },
            },
            include: { tier: { select: { level: true } } },
          })
        : [],
      loadPostStats(
        this.db,
        posts.map((p) => p.id),
        viewer,
      ),
    ]);
    const byCreator = new Map<string, SubscriptionForAccess>(
      subs.map((sub) => [
        sub.creatorId,
        {
          status: sub.status,
          currentPeriodEnd: sub.currentPeriodEnd,
          tierLevel: sub.tier.level,
        },
      ]),
    );
    return Promise.all(
      posts.map(async (p) => ({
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
    );
  }

  /**
   * Главная: новые публикации всех авторов, с поиском по заголовку и фильтром по типу.
   * Закрытые посты тоже показываем (заголовок, обложка-заглушка, длительность), чтобы зритель
   * знал, что есть у автора. ДОГАДКА: порядок просто по дате, без рекомендаций.
   */
  async explore(
    viewer: Viewer | null,
    opts: {
      cursor?: string;
      limit?: string;
      q?: string;
      kind?: PostKindFilter;
    },
  ) {
    const limit = Math.min(Math.max(Number(opts.limit) || 24, 1), 60);
    const now = new Date();
    const q = opts.q?.trim().slice(0, 100);
    const posts = await this.db.post.findMany({
      where: {
        AND: [
          PostsService.published(now),
          PostsService.kindFilter(opts.kind),
          q
            ? {
                OR: [
                  { title: { contains: q, mode: 'insensitive' } },
                  { teaser: { contains: q, mode: 'insensitive' } },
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
      include: { ...postInclude, creator: { select: creatorRefSelect } },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    });
    const page = posts.slice(0, limit);
    return {
      items: await this.renderMany(viewer, page, now),
      nextCursor: posts.length > limit ? page[page.length - 1].id : null,
    };
  }

  /** «Следующее» рядом с плеером: сначала другие посты этого автора, потом новые у остальных. */
  async related(viewer: Viewer | null, postId: string, limitRaw?: string) {
    const limit = Math.min(Math.max(Number(limitRaw) || 12, 1), 30);
    const now = new Date();
    const post = await this.db.post.findUnique({
      where: { id: postId },
      select: { id: true, creatorId: true },
    });
    if (!post) throw notFound('Пост');
    const include = { ...postInclude, creator: { select: creatorRefSelect } };
    const same = await this.db.post.findMany({
      where: {
        ...PostsService.published(now),
        creatorId: post.creatorId,
        id: { not: post.id },
      },
      include,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    const others =
      same.length < limit
        ? await this.db.post.findMany({
            where: {
              ...PostsService.published(now),
              creatorId: { not: post.creatorId },
            },
            include,
            orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
            take: limit - same.length,
          })
        : [];
    return { items: await this.renderMany(viewer, [...same, ...others], now) };
  }

  /** Какие из постов зритель купил отдельно. */
  async purchasedIds(viewer: Viewer | null, postIds: string[]) {
    if (!viewer || postIds.length === 0) return new Set<string>();
    const rows = await this.db.postPurchase.findMany({
      where: { userId: viewer.userId, postId: { in: postIds } },
      select: { postId: true },
    });
    return new Set(rows.map((r) => r.postId));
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
