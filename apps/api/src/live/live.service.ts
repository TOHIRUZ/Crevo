import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type {
  CreateLiveInput,
  LiveChatMessage,
  LiveChatPage,
  LiveIngest,
  LiveView,
  StudioLiveView,
  UpdateLiveInput,
} from '@crevo/shared';
import { badRequest, conflict, forbidden, notFound } from '../common/errors.js';
import { requireCreator } from '../creators/creators.service.js';
import {
  type SubscriptionForAccess,
  type Viewer,
  canViewPost,
} from '../domain/access.js';
import type { LiveStream, Prisma } from '../generated/prisma/client.js';
import { MediaService, type MuxEvent } from '../media/media.service.js';
import {
  type FileVideoProvider,
  type MuxVideoProvider,
  VIDEO_PROVIDER,
} from '../media/video.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Куда автор шлёт сигнал (Mux Live, глобальная точка входа). */
export const MUX_RTMPS_URL = 'rtmps://global-live.mux.com:443/app';
export const MUX_RTMP_URL = 'rtmp://global-live.mux.com:5222/app';
/** Тестовый режим без ключей Mux: вместо сигнала автора крутится открытое демо-видео Mux. */
export const TEST_STREAM_URL =
  'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
/**
 * ДОГАДКА: подписанная ссылка на поток живёт 12 часов (дольше любого эфира),
 * клиенты всё равно перезапрашивают эфир раз в полминуты и берут новую ссылку заранее.
 */
const LIVE_URL_TTL_MS = 12 * 60 * 60 * 1000;
/** «Смотрят сейчас»: отмечались последние 60 секунд (клиент отмечается раз в 20). */
const VIEWER_WINDOW_MS = 60 * 1000;
/** Не чаще одного сообщения в чат раз в 2 секунды от одного человека. */
const CHAT_COOLDOWN_MS = 2000;
const CHAT_PAGE = 100;
/** Удалённые сообщения сообщаем клиентам ещё 5 минут, чтобы те убрали их у себя. */
const CHAT_DELETED_WINDOW_MS = 5 * 60 * 1000;

const liveInclude = {
  creator: {
    select: {
      id: true,
      handle: true,
      displayName: true,
      avatarUrl: true,
      deletedAt: true,
      userId: true,
    },
  },
  minTier: { select: { id: true, title: true, level: true } },
} as const;
type LiveRow = Prisma.LiveStreamGetPayload<{ include: typeof liveInclude }>;

/**
 * Прямые эфиры. Автор создаёт эфир и получает ключ для OBS (или Larix/Streamlabs на телефоне),
 * Mux присылает вебхук, когда пошёл сигнал (live) и когда он пропал (ended). Смотреть могут те,
 * кому открыт доступ по правилам постов; подписанная ссылка на поток выдаётся только им.
 * Запись эфира Mux сохраняет сам; мы делаем из неё пост с теми же правилами доступа.
 */
@Injectable()
export class LiveService implements OnModuleInit {
  private readonly log = new Logger(LiveService.name);

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(VIDEO_PROVIDER)
    private readonly video: MuxVideoProvider | FileVideoProvider,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    this.media.setLiveHandler((e) => this.handleMuxEvent(e));
  }

  private get mux(): MuxVideoProvider | null {
    return this.video.kind === 'mux' ? this.video : null;
  }

  // ---------- Студия автора ----------

  async create(viewer: Viewer, input: CreateLiveInput) {
    const creatorId = requireCreator(viewer);
    await this.assertOwnTier(creatorId, input.minTierId);
    let live = await this.db.liveStream.create({
      data: {
        creatorId,
        title: input.title,
        description: input.description,
        visibility: input.visibility,
        minTierId: input.minTierId ?? null,
        scheduledAt: input.scheduledAt ?? null,
        saveRecording: input.saveRecording,
      },
    });
    if (this.mux) {
      try {
        const ls = await this.mux.createLiveStream(live.id);
        live = await this.db.liveStream.update({
          where: { id: live.id },
          data: {
            muxLiveStreamId: ls.liveStreamId,
            streamKey: ls.streamKey,
            muxPlaybackId: ls.playbackId,
          },
        });
      } catch (err) {
        await this.db.liveStream.delete({ where: { id: live.id } });
        throw err;
      }
    } else {
      live = await this.db.liveStream.update({
        where: { id: live.id },
        data: { streamKey: `test-${randomBytes(12).toString('hex')}` },
      });
    }
    return this.studioOne(viewer, live.id);
  }

  async studioList(viewer: Viewer): Promise<LiveView[]> {
    const creatorId = requireCreator(viewer);
    const rows = await this.db.liveStream.findMany({
      where: { creatorId },
      include: liveInclude,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const viewers = await this.viewerCounts(rows);
    return rows.map((r) => this.toView(r, viewer, null, viewers.get(r.id)));
  }

  async studioOne(viewer: Viewer, id: string): Promise<StudioLiveView> {
    const live = await this.ownLive(viewer, id);
    const row = await this.db.liveStream.findUniqueOrThrow({
      where: { id: live.id },
      include: liveInclude,
    });
    const viewers = await this.viewerCounts([row]);
    return {
      ...this.toView(row, viewer, null, viewers.get(row.id)),
      ingest: this.ingest(row),
    };
  }

  async update(viewer: Viewer, id: string, input: UpdateLiveInput) {
    const live = await this.ownLive(viewer, id);
    if (live.status === 'ended') throw conflict('live_ended');
    const visibility = input.visibility ?? live.visibility;
    const minTierId =
      input.minTierId !== undefined
        ? input.minTierId
        : input.visibility && input.visibility !== 'tier'
          ? null
          : live.minTierId;
    if ((visibility === 'tier') !== Boolean(minTierId)) {
      throw badRequest(
        'invalid_tier',
        'minTierId обязателен для visibility=tier и запрещён для остальных',
      );
    }
    await this.assertOwnTier(live.creatorId, minTierId);
    await this.db.liveStream.update({
      where: { id },
      data: { ...input, visibility, minTierId: minTierId ?? null },
    });
    return this.studioOne(viewer, id);
  }

  /** Тестовый режим: «сигнал пошёл» по кнопке. С Mux эфир начинается сам, когда OBS подключился. */
  async startTest(viewer: Viewer, id: string) {
    const live = await this.ownLive(viewer, id);
    if (this.mux) throw conflict('live_starts_from_encoder');
    if (live.status !== 'scheduled') throw conflict('live_not_scheduled');
    await this.goLive(live.id);
    return this.studioOne(viewer, id);
  }

  async end(viewer: Viewer, id: string) {
    const live = await this.ownLive(viewer, id);
    if (live.status === 'ended') return this.studioOne(viewer, id);
    if (this.mux && live.muxLiveStreamId) {
      // complete закрывает запись сразу; ключ отключаем, когда Mux пришлёт idle.
      await this.mux.completeLiveStream(live.muxLiveStreamId);
    }
    await this.finish(live.id);
    if (this.mux && live.muxLiveStreamId && live.status === 'scheduled') {
      // Сигнала не было: idle не придёт, отключаем ключ сразу.
      await this.mux.disableLiveStream(live.muxLiveStreamId);
    }
    return this.studioOne(viewer, id);
  }

  async resetKey(viewer: Viewer, id: string) {
    const live = await this.ownLive(viewer, id);
    if (live.status === 'ended') throw conflict('live_ended');
    const streamKey =
      this.mux && live.muxLiveStreamId
        ? await this.mux.resetStreamKey(live.muxLiveStreamId)
        : `test-${randomBytes(12).toString('hex')}`;
    await this.db.liveStream.update({ where: { id }, data: { streamKey } });
    return this.studioOne(viewer, id);
  }

  async remove(viewer: Viewer, id: string) {
    const live = await this.ownLive(viewer, id);
    if (live.status === 'live') throw conflict('live_in_progress');
    if (this.mux && live.muxLiveStreamId) {
      await this.mux.deleteLiveStream(live.muxLiveStreamId);
    }
    // Пост с записью остаётся: автор удаляет его отдельно, как любой пост.
    await this.db.liveStream.delete({ where: { id } });
  }

  // ---------- Зрители ----------

  /** Эфиры: идущие сейчас у всех авторов и анонсы авторов, на которых зритель подписан. */
  async list(viewer: Viewer | null, handle?: string) {
    const creatorFilter: Prisma.LiveStreamWhereInput = handle
      ? { creator: { handle, deletedAt: null } }
      : { creator: { deletedAt: null } };
    const live = await this.db.liveStream.findMany({
      where: { ...creatorFilter, status: 'live', hiddenAt: null },
      include: liveInclude,
      orderBy: { startedAt: 'desc' },
      take: 50,
    });
    let upcomingWhere: Prisma.LiveStreamWhereInput | null = null;
    if (handle) {
      upcomingWhere = { ...creatorFilter, status: 'scheduled', hiddenAt: null };
    } else if (viewer) {
      upcomingWhere = {
        ...creatorFilter,
        status: 'scheduled',
        hiddenAt: null,
        creator: {
          deletedAt: null,
          subscriptions: {
            some: { subscriberId: viewer.userId, status: { not: 'expired' } },
          },
        },
      };
    }
    const upcoming = upcomingWhere
      ? await this.db.liveStream.findMany({
          where: upcomingWhere,
          include: liveInclude,
          orderBy: [{ scheduledAt: { sort: 'asc', nulls: 'last' } }],
          take: 20,
        })
      : [];
    const rows = [...live, ...upcoming];
    const [subs, viewers] = await Promise.all([
      this.viewerSubscriptions(
        viewer,
        rows.map((r) => r.creatorId),
      ),
      this.viewerCounts(live),
    ]);
    // В списках ссылку на поток не отдаём: её получает страница эфира.
    const view = (r: LiveRow) => ({
      ...this.toView(
        r,
        viewer,
        subs.get(r.creatorId) ?? null,
        viewers.get(r.id),
      ),
      playback: null,
    });
    return { live: live.map(view), upcoming: upcoming.map(view) };
  }

  async getOne(viewer: Viewer | null, id: string): Promise<LiveView> {
    const row = await this.visibleLive(viewer, id);
    const subs = await this.viewerSubscriptions(viewer, [row.creatorId]);
    const viewers = await this.viewerCounts([row]);
    return this.toView(
      row,
      viewer,
      subs.get(row.creatorId) ?? null,
      viewers.get(row.id),
    );
  }

  /** Зритель на странице эфира: для счётчика «смотрят сейчас». */
  async heartbeat(viewer: Viewer, id: string) {
    const row = await this.accessibleLive(viewer, id);
    if (row.status !== 'live') return { viewers: 0 };
    const now = new Date();
    await this.db.liveViewer.upsert({
      where: { liveId_userId: { liveId: id, userId: viewer.userId } },
      create: { liveId: id, userId: viewer.userId },
      update: { lastSeenAt: now },
    });
    return { viewers: (await this.viewerCounts([row])).get(id) ?? 0 };
  }

  // ---------- Чат ----------

  async chat(
    viewer: Viewer | null,
    id: string,
    after?: string,
  ): Promise<LiveChatPage> {
    const row = await this.accessibleLive(viewer, id);
    const now = new Date();
    let since: { createdAt: Date; id: string } | null = null;
    if (after) {
      since = await this.db.liveChatMessage.findFirst({
        where: { id: after, liveId: id },
        select: { createdAt: true, id: true },
      });
    }
    const [messages, deleted, viewers] = await Promise.all([
      this.db.liveChatMessage.findMany({
        where: {
          liveId: id,
          deletedAt: null,
          ...(since
            ? {
                OR: [
                  { createdAt: { gt: since.createdAt } },
                  { createdAt: since.createdAt, id: { gt: since.id } },
                ],
              }
            : {}),
        },
        include: {
          user: {
            select: {
              displayName: true,
              creatorProfile: { select: { avatarUrl: true, displayName: true } },
            },
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: CHAT_PAGE,
      }),
      after
        ? this.db.liveChatMessage.findMany({
            where: {
              liveId: id,
              deletedAt: {
                gt: new Date(now.getTime() - CHAT_DELETED_WINDOW_MS),
              },
            },
            select: { id: true },
          })
        : [],
      this.viewerCounts([row]),
    ]);
    return {
      messages: messages.reverse().map((m): LiveChatMessage => ({
        id: m.id,
        userId: m.userId,
        name: m.user.creatorProfile?.displayName ?? m.user.displayName,
        avatarUrl: m.user.creatorProfile?.avatarUrl ?? null,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
        isAuthor: m.userId === row.creator.userId,
      })),
      deletedIds: deleted.map((d) => d.id),
      viewers: viewers.get(id) ?? 0,
      status: row.status,
    };
  }

  async postChat(viewer: Viewer, id: string, body: string) {
    const row = await this.accessibleLive(viewer, id);
    if (row.status !== 'live') throw conflict('live_not_running');
    const last = await this.db.liveChatMessage.findFirst({
      where: { liveId: id, userId: viewer.userId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (last && Date.now() - last.createdAt.getTime() < CHAT_COOLDOWN_MS) {
      throw conflict('chat_too_fast');
    }
    const m = await this.db.liveChatMessage.create({
      data: { liveId: id, userId: viewer.userId, body },
      include: {
        user: {
          select: {
            displayName: true,
            creatorProfile: { select: { avatarUrl: true, displayName: true } },
          },
        },
      },
    });
    return {
      id: m.id,
      userId: m.userId,
      name: m.user.creatorProfile?.displayName ?? m.user.displayName,
      avatarUrl: m.user.creatorProfile?.avatarUrl ?? null,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
      isAuthor: m.userId === row.creator.userId,
    } satisfies LiveChatMessage;
  }

  /** Удалить сообщение: его автор, автор эфира или админ. */
  async deleteChat(viewer: Viewer, id: string, messageId: string) {
    const m = await this.db.liveChatMessage.findUnique({
      where: { id: messageId },
      include: { live: { select: { creatorId: true } } },
    });
    if (!m || m.liveId !== id || m.deletedAt) throw notFound('Сообщение');
    const allowed =
      m.userId === viewer.userId ||
      viewer.role === 'admin' ||
      viewer.creatorProfileId === m.live.creatorId;
    if (!allowed) throw forbidden();
    await this.db.liveChatMessage.update({
      where: { id: messageId },
      data: { deletedAt: new Date() },
    });
  }

  // ---------- Вебхук Mux ----------

  /** true: событие про эфир или его запись. */
  async handleMuxEvent(event: MuxEvent): Promise<boolean> {
    const d = event.data;
    if (event.type.startsWith('video.live_stream.')) {
      const live = await this.db.liveStream.findUnique({
        where: { muxLiveStreamId: d.id },
      });
      if (!live) return true;
      if (event.type === 'video.live_stream.active') {
        if (live.status === 'scheduled') await this.goLive(live.id);
      } else if (event.type === 'video.live_stream.idle') {
        if (live.status === 'live') await this.finish(live.id);
        // Эфир окончен: ключ больше не принимает сигнал (новый эфир = новый ключ).
        if (live.status !== 'scheduled' && this.mux) {
          await this.mux
            .disableLiveStream(d.id)
            .catch((err: unknown) =>
              this.log.warn(`Mux disable ${d.id}: ${String(err)}`),
            );
        }
      }
      return true;
    }
    if (event.type.startsWith('video.asset.') && d.live_stream_id) {
      // Ассет записи: готов уже во время эфира, а полностью — по live_stream_completed.
      if (event.type === 'video.asset.live_stream_completed') {
        await this.saveRecording(d.live_stream_id, d);
      }
      // Копии для скачивания записи обновляет MediaService (по muxAssetId).
      return event.type !== 'video.asset.static_rendition.ready';
    }
    return false;
  }

  /** Запись эфира становится постом с теми же правилами доступа. Несколько ассетов — несколько видео в посте. */
  private async saveRecording(muxLiveStreamId: string, d: MuxEvent['data']) {
    const live = await this.db.liveStream.findUnique({
      where: { muxLiveStreamId },
    });
    if (!live) return;
    if (!live.saveRecording) {
      if (this.mux) await this.mux.deleteAsset(d.id);
      return;
    }
    const playback = d.playback_ids?.find((p) => p.policy === 'signed');
    if (!playback) return;
    if (await this.db.media.findUnique({ where: { muxAssetId: d.id } })) return;
    const track = d.tracks?.find((t) => t.type === 'video');
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      const fresh = await tx.liveStream.findUniqueOrThrow({
        where: { id: live.id },
      });
      let postId = fresh.recordingPostId;
      if (!postId) {
        const post = await tx.post.create({
          data: {
            creatorId: live.creatorId,
            title: live.title,
            teaser: live.description.slice(0, 280),
            body: live.description,
            visibility: live.visibility,
            minTierId: live.minTierId,
            publishedAt: live.startedAt ?? now,
            // О начале эфира уже был пуш: запись не рассылаем.
            notifiedAt: now,
          },
        });
        postId = post.id;
        await tx.liveStream.update({
          where: { id: live.id },
          data: { recordingPostId: postId },
        });
      }
      const position = await tx.media.count({ where: { postId } });
      await tx.media.create({
        data: {
          creatorId: live.creatorId,
          postId,
          position,
          kind: 'video',
          status: 'ready',
          contentType: 'video/mp4',
          sizeBytes: 0,
          fileName: `${live.title}.mp4`,
          muxAssetId: d.id,
          muxPlaybackId: playback.id,
          durationSec: d.duration ?? null,
          width: track?.max_width ?? null,
          height: track?.max_height ?? null,
        },
      });
    });
  }

  // ---------- Внутреннее ----------

  private async goLive(id: string) {
    const res = await this.db.liveStream.updateMany({
      where: { id, status: 'scheduled' },
      data: { status: 'live', startedAt: new Date() },
    });
    if (res.count) this.notifications.liveSoon(id);
  }

  private async finish(id: string) {
    await this.db.liveStream.updateMany({
      where: { id, status: { not: 'ended' } },
      data: { status: 'ended', endedAt: new Date() },
    });
  }

  private ingest(row: LiveStream): LiveIngest | null {
    if (row.status === 'ended' || !row.streamKey) return null;
    return {
      serverUrl: this.mux ? MUX_RTMPS_URL : 'rtmps://test.invalid/app',
      rtmpUrl: this.mux ? MUX_RTMP_URL : 'rtmp://test.invalid/app',
      streamKey: row.streamKey,
      testMode: !this.mux,
    };
  }

  private toView(
    row: LiveRow,
    viewer: Viewer | null,
    sub: SubscriptionForAccess | null,
    viewers = 0,
    now = new Date(),
  ): LiveView {
    const access = canViewPost(
      viewer,
      {
        creatorId: row.creatorId,
        visibility: row.visibility,
        minTierLevel: row.minTier?.level,
      },
      sub,
      now,
    );
    let playback: LiveView['playback'] = null;
    if (access.allowed && row.status === 'live') {
      const expiresAt = new Date(now.getTime() + LIVE_URL_TTL_MS);
      if (this.mux && row.muxPlaybackId) {
        const p = this.mux.playback(row.muxPlaybackId, expiresAt);
        playback = { ...p, expiresAt: expiresAt.toISOString() };
      } else if (!this.mux) {
        playback = {
          streamUrl: TEST_STREAM_URL,
          posterUrl: null,
          expiresAt: expiresAt.toISOString(),
        };
      }
    }
    return {
      id: row.id,
      creator: {
        id: row.creator.id,
        handle: row.creator.handle,
        displayName: row.creator.displayName,
        avatarUrl: row.creator.avatarUrl,
      },
      title: row.title,
      description: row.description,
      visibility: row.visibility,
      minTier: row.minTier,
      status: row.status,
      scheduledAt: row.scheduledAt?.toISOString() ?? null,
      startedAt: row.startedAt?.toISOString() ?? null,
      endedAt: row.endedAt?.toISOString() ?? null,
      saveRecording: row.saveRecording,
      recordingPostId: row.recordingPostId,
      viewers: row.status === 'live' ? viewers : 0,
      locked: !access.allowed,
      accessReason: access.reason,
      playback,
      testMode: !this.mux,
    };
  }

  private async viewerCounts(rows: Pick<LiveStream, 'id' | 'status'>[]) {
    const ids = rows.filter((r) => r.status === 'live').map((r) => r.id);
    if (!ids.length) return new Map<string, number>();
    const counts = await this.db.liveViewer.groupBy({
      by: ['liveId'],
      where: {
        liveId: { in: ids },
        lastSeenAt: { gt: new Date(Date.now() - VIEWER_WINDOW_MS) },
      },
      _count: { _all: true },
    });
    return new Map(counts.map((c) => [c.liveId, c._count._all]));
  }

  private async viewerSubscriptions(
    viewer: Viewer | null,
    creatorIds: string[],
  ) {
    const map = new Map<string, SubscriptionForAccess>();
    if (!viewer || !creatorIds.length) return map;
    const subs = await this.db.subscription.findMany({
      where: { subscriberId: viewer.userId, creatorId: { in: creatorIds } },
      include: { tier: { select: { level: true } } },
    });
    for (const s of subs) {
      map.set(s.creatorId, {
        status: s.status,
        currentPeriodEnd: s.currentPeriodEnd,
        tierLevel: s.tier.level,
      });
    }
    return map;
  }

  /** Эфир, который зритель вправе видеть в списках (не скрыт, автор не удалён). Автору видно всё своё. */
  private async visibleLive(viewer: Viewer | null, id: string) {
    const row = await this.db.liveStream.findUnique({
      where: { id },
      include: liveInclude,
    });
    const own =
      viewer?.creatorProfileId && row?.creatorId === viewer.creatorProfileId;
    if (
      !row ||
      (!own &&
        (row.creator.deletedAt || (row.hiddenAt && viewer?.role !== 'admin')))
    ) {
      throw notFound('Эфир');
    }
    return row;
  }

  /** Эфир, к которому у зрителя есть доступ (чат, счётчик). */
  private async accessibleLive(viewer: Viewer | null, id: string) {
    const row = await this.visibleLive(viewer, id);
    const subs = await this.viewerSubscriptions(viewer, [row.creatorId]);
    const view = this.toView(row, viewer, subs.get(row.creatorId) ?? null);
    if (view.locked) throw forbidden(view.accessReason);
    return row;
  }

  private async ownLive(viewer: Viewer, id: string) {
    const creatorId = requireCreator(viewer);
    const live = await this.db.liveStream.findUnique({ where: { id } });
    if (!live || live.creatorId !== creatorId) throw notFound('Эфир');
    return live;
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
