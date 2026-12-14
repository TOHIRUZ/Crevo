import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { DownloadsCheck, PostDownload } from '@crevo/shared';
import { ApiError, notFound } from '../common/errors.js';
import { type Viewer, canViewPost, offlineUntil } from '../domain/access.js';
import { MediaService } from '../media/media.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PostsService } from './posts.service.js';

/** Ссылка на скачивание: хватит, чтобы начать загрузку большого файла. */
const DOWNLOAD_URL_TTL_SEC = 60 * 60;

/**
 * Скачивание видео в приложение (без DRM, по решению владельца: файл лежит в песочнице приложения).
 * Скачать может тот, кому открыт пост. Срок офлайн-просмотра ограничен подпиской (offlineUntil);
 * приложение регулярно проверяет скачанное через /me/downloads/check и удаляет то, к чему доступа больше нет.
 */
@Injectable()
export class DownloadsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PostsService) private readonly posts: PostsService,
    @Inject(MediaService) private readonly media: MediaService,
  ) {}

  async download(
    viewer: Viewer,
    postId: string,
    now = new Date(),
  ): Promise<PostDownload> {
    const post = await this.db.post.findUnique({
      where: { id: postId },
      include: {
        minTier: { select: { level: true } },
        media: { where: { kind: 'video' }, orderBy: { position: 'asc' } },
        creator: { select: { deletedAt: true } },
      },
    });
    const isOwner = post && viewer.creatorProfileId === post.creatorId;
    if (
      !post ||
      post.creator.deletedAt ||
      ((post.publishedAt > now || post.draft || post.hiddenAt) && !isOwner)
    ) {
      throw notFound('Пост');
    }
    const sub = await this.posts.viewerSubscription(viewer, post.creatorId);
    const bought = await this.posts.purchasedIds(viewer, [post.id]);
    const decision = canViewPost(
      viewer,
      {
        ...post,
        minTierLevel: post.minTier?.level,
        purchased: bought.has(post.id),
      },
      sub,
      now,
    );
    const until = offlineUntil(decision, sub, now);
    if (!until) {
      throw new ApiError(
        HttpStatus.FORBIDDEN,
        'post_locked',
        'Скачать можно только открытый вам пост',
      );
    }
    const ready = post.media.filter((m) => m.status === 'ready');
    if (ready.length === 0) throw badRequestNoVideo();
    const items: PostDownload['items'] = [];
    for (const m of ready) {
      const link = await this.media.downloadLink(m, DOWNLOAD_URL_TTL_SEC, now);
      if (!link) {
        throw new ApiError(
          HttpStatus.CONFLICT,
          'download_preparing',
          'Видео готовится к скачиванию, попробуйте через несколько минут',
        );
      }
      items.push({
        mediaId: m.id,
        url: link.url,
        durationSec: m.durationSec,
        width: m.width,
        height: m.height,
      });
    }
    return { postId: post.id, offlineUntil: until.toISOString(), items };
  }

  /** Проверка скачанного: доступ мог закончиться (подписка истекла, пост удалён или закрыт). */
  async check(
    viewer: Viewer,
    postIds: string[],
    now = new Date(),
  ): Promise<DownloadsCheck> {
    const ids = [...new Set(postIds)];
    const posts = await this.db.post.findMany({
      where: { id: { in: ids } },
      include: {
        minTier: { select: { level: true } },
        creator: { select: { deletedAt: true } },
      },
    });
    const byId = new Map(posts.map((p) => [p.id, p]));
    const subs = new Map<
      string,
      Awaited<ReturnType<PostsService['viewerSubscription']>>
    >();
    for (const p of posts) {
      if (!subs.has(p.creatorId))
        subs.set(
          p.creatorId,
          await this.posts.viewerSubscription(viewer, p.creatorId),
        );
    }
    const bought = await this.posts.purchasedIds(viewer, ids);
    return {
      items: ids.map((postId) => {
        const p = byId.get(postId);
        const hidden =
          !p ||
          p.creator.deletedAt ||
          ((p.publishedAt > now || p.draft || p.hiddenAt) &&
            viewer.creatorProfileId !== p.creatorId);
        if (hidden) return { postId, allowed: false, offlineUntil: null };
        const sub = subs.get(p.creatorId) ?? null;
        const until = offlineUntil(
          canViewPost(
            viewer,
            {
              ...p,
              minTierLevel: p.minTier?.level,
              purchased: bought.has(p.id),
            },
            sub,
            now,
          ),
          sub,
          now,
        );
        return {
          postId,
          allowed: Boolean(until),
          offlineUntil: until?.toISOString() ?? null,
        };
      }),
    };
  }
}

const badRequestNoVideo = () =>
  new ApiError(HttpStatus.BAD_REQUEST, 'no_video', 'В посте нет видео');
