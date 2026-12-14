import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { WatchProgressInput } from '@crevo/shared';
import { notFound } from '../common/errors.js';
import { type Viewer, isSubscriptionEntitled } from '../domain/access.js';
import { ActivityService } from '../activity/activity.service.js';
import { requestClient } from '../activity/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EngagementService } from './engagement.service.js';
import {
  PostsService,
  creatorRefSelect,
  postInclude,
} from './posts.service.js';

const postWithCreator = {
  ...postInclude,
  creator: { select: creatorRefSelect },
} as const;

/** Сколько дней видео считается новым в разделе «Новое». ДОГАДКА. */
export const NEW_VIDEO_DAYS = 14;

/** Плеер шлёт позицию раз в несколько секунд: больший скачок вперёд значит перемотку. */
export const MAX_WATCH_STEP_SEC = 90;

/** Меньше этого с начала видео в «Продолжить просмотр» не попадает: человек только открыл. */
export const MIN_RESUME_SEC = 5;

/**
 * Досмотрел ли зритель: последние 5% видео, но не больше 30 секунд до конца (титры).
 * ДОГАДКА: так же, как обычно считают видеоплатформы.
 */
export function isCompleted(positionSec: number, durationSec: number | null) {
  if (!durationSec) return false;
  return positionSec >= Math.max(durationSec * 0.95, durationSec - 30);
}

/**
 * Библиотека зрителя: история, «Продолжить просмотр» и «Смотреть позже».
 * Записывать просмотр может только тот, кому пост открыт; в списках закрытые посты
 * остаются закрытыми (если подписка кончилась, пост в истории приходит без содержимого).
 */
@Injectable()
export class WatchService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PostsService) private readonly posts: PostsService,
    @Inject(EngagementService) private readonly engagement: EngagementService,
    @Inject(ActivityService) private readonly activity: ActivityService,
  ) {}

  /** Открыл пост или продвинулся в видео: запись в истории и место, с которого продолжить. */
  async saveProgress(
    viewer: Viewer,
    postId: string,
    input: WatchProgressInput,
    req?: Request,
  ) {
    await this.engagement.openPost(viewer, postId);
    const key = { userId_postId: { userId: viewer.userId, postId } };
    const prev = await this.db.watchProgress.findUnique({ where: key });
    const durationSec = input.durationSec ?? prev?.durationSec ?? null;
    const positionSec = durationSec
      ? Math.min(input.positionSec, durationSec)
      : input.positionSec;
    const completed = isCompleted(positionSec, durationSec);
    // Время просмотра: продвижение вперёд с прошлого сохранения. Скачок больше MAX_WATCH_STEP_SEC
    // считаем перемоткой, назад (пересмотр) не считаем.
    const step = positionSec - (prev?.positionSec ?? 0);
    const watched = step > 0 && step <= MAX_WATCH_STEP_SEC ? step : 0;
    const client = req ? requestClient(req) : null;
    const data = {
      positionSec,
      durationSec,
      completed,
      watchedSec: (prev?.watchedSec ?? 0) + watched,
      // Досмотр засчитываем один раз: пересмотр с начала дату не сдвигает.
      completedAt: prev?.completedAt ?? (completed ? new Date() : null),
    };
    const row = await this.db.watchProgress.upsert({
      where: key,
      create: { userId: viewer.userId, postId, ...data, client },
      update: data,
    });
    if (req && client)
      await this.activity
        .addWatch(viewer.userId, client, req, {
          views: prev ? 0 : 1,
          watchedSec: watched,
        })
        .catch(() => undefined);
    return {
      positionSec: row.positionSec,
      durationSec: row.durationSec,
      completed: row.completed,
    };
  }

  /** Недосмотренные видео, последние сверху. Посты, к которым пропал доступ, не показываем. */
  async continueWatching(viewer: Viewer, limitRaw?: string) {
    const limit = Math.min(Math.max(Number(limitRaw) || 12, 1), 50);
    const now = new Date();
    const rows = await this.db.watchProgress.findMany({
      where: {
        userId: viewer.userId,
        completed: false,
        positionSec: { gte: MIN_RESUME_SEC },
        durationSec: { not: null },
        post: PostsService.published(now),
      },
      include: { post: { include: postWithCreator } },
      orderBy: { updatedAt: 'desc' },
      take: limit,
    });
    const items = await this.posts.renderMany(
      viewer,
      rows.map((r) => r.post),
      now,
    );
    return { items: items.filter((p) => !p.locked) };
  }

  /**
   * «Новое»: свежие видео авторов, на которых зритель подписан (с действующей подпиской),
   * которые он ещё не открывал. Посты выше его тарифа приходят закрытыми.
   */
  async newVideos(viewer: Viewer, cursor?: string, limitRaw?: string) {
    const limit = Math.min(Math.max(Number(limitRaw) || 24, 1), 60);
    const now = new Date();
    const subs = await this.db.subscription.findMany({
      where: { subscriberId: viewer.userId, status: { not: 'expired' } },
      include: { tier: { select: { level: true } } },
    });
    const creatorIds = subs
      .filter((s) =>
        isSubscriptionEntitled(
          {
            status: s.status,
            currentPeriodEnd: s.currentPeriodEnd,
            tierLevel: s.tier.level,
          },
          now,
        ),
      )
      .map((s) => s.creatorId);
    if (creatorIds.length === 0) return { items: [], nextCursor: null };
    const since = new Date(now.getTime() - NEW_VIDEO_DAYS * 86_400_000);
    const posts = await this.db.post.findMany({
      where: {
        AND: [
          PostsService.published(now),
          PostsService.kindFilter('video'),
          {
            creatorId: { in: creatorIds },
            publishedAt: { gte: since },
            watchProgress: { none: { userId: viewer.userId } },
          },
        ],
      },
      include: postWithCreator,
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = posts.slice(0, limit);
    return {
      items: await this.posts.renderMany(viewer, page, now),
      nextCursor: posts.length > limit ? page[page.length - 1].id : null,
    };
  }

  async history(viewer: Viewer, cursor?: string, limitRaw?: string) {
    const limit = Math.min(Math.max(Number(limitRaw) || 24, 1), 60);
    const now = new Date();
    const rows = await this.db.watchProgress.findMany({
      where: { userId: viewer.userId, post: PostsService.published(now) },
      include: { post: { include: postWithCreator } },
      orderBy: [{ updatedAt: 'desc' }, { postId: 'desc' }],
      take: limit + 1,
      ...(cursor
        ? {
            cursor: {
              userId_postId: { userId: viewer.userId, postId: cursor },
            },
            skip: 1,
          }
        : {}),
    });
    const page = rows.slice(0, limit);
    const views = await this.posts.renderMany(
      viewer,
      page.map((r) => r.post),
      now,
    );
    return {
      items: views.map((v, i) => ({
        ...v,
        watchedAt: page[i].updatedAt.toISOString(),
      })),
      nextCursor: rows.length > limit ? page[page.length - 1].postId : null,
    };
  }

  async removeFromHistory(viewer: Viewer, postId: string) {
    await this.db.watchProgress.deleteMany({
      where: { userId: viewer.userId, postId },
    });
  }

  async clearHistory(viewer: Viewer) {
    await this.db.watchProgress.deleteMany({
      where: { userId: viewer.userId },
    });
  }

  async watchLater(viewer: Viewer, cursor?: string, limitRaw?: string) {
    const limit = Math.min(Math.max(Number(limitRaw) || 24, 1), 60);
    const now = new Date();
    const rows = await this.db.watchLater.findMany({
      where: { userId: viewer.userId, post: PostsService.published(now) },
      include: { post: { include: postWithCreator } },
      orderBy: [{ createdAt: 'desc' }, { postId: 'desc' }],
      take: limit + 1,
      ...(cursor
        ? {
            cursor: {
              userId_postId: { userId: viewer.userId, postId: cursor },
            },
            skip: 1,
          }
        : {}),
    });
    const page = rows.slice(0, limit);
    const views = await this.posts.renderMany(
      viewer,
      page.map((r) => r.post),
      now,
    );
    return {
      items: views.map((v, i) => ({
        ...v,
        savedAt: page[i].createdAt.toISOString(),
      })),
      nextCursor: rows.length > limit ? page[page.length - 1].postId : null,
    };
  }

  /**
   * Добавить в «Смотреть позже». Закрытый пост тоже можно: посмотреть после подписки.
   * Черновики и отложенные посты чужим не видны (404).
   */
  async addWatchLater(viewer: Viewer, postId: string) {
    const now = new Date();
    const post = await this.db.post.findFirst({
      where: {
        id: postId,
        OR: [
          PostsService.published(now),
          ...(viewer.creatorProfileId
            ? [{ creatorId: viewer.creatorProfileId }]
            : []),
        ],
      },
      select: { id: true },
    });
    if (!post) throw notFound('Пост');
    await this.db.watchLater.upsert({
      where: { userId_postId: { userId: viewer.userId, postId } },
      create: { userId: viewer.userId, postId },
      update: {},
    });
    return { inWatchLater: true };
  }

  async removeWatchLater(viewer: Viewer, postId: string) {
    await this.db.watchLater.deleteMany({
      where: { userId: viewer.userId, postId },
    });
    return { inWatchLater: false };
  }
}
