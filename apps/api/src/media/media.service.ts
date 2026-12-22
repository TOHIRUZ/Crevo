import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  type CreateUploadInput,
  MEDIA_LIMITS,
  type MediaView,
  type UploadTicket,
} from '@crevo/shared';
import { ApiError, badRequest, conflict, notFound } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import { requireCreator } from '../creators/creators.service.js';
import type { Media, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OBJECT_STORAGE, type ObjectStorage } from './storage.js';
import {
  type FileVideoProvider,
  type MuxVideoProvider,
  VIDEO_PROVIDER,
} from './video.js';

/** ДОГАДКА: сколько живут подписанные ссылки на фото и видео (как токены Mux, 6 часов). */
export const MEDIA_URL_TTL_SEC = 6 * 60 * 60;

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/x-matroska': 'mkv',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/webm': 'weba',
  'audio/flac': 'flac',
  'audio/x-flac': 'flac',
};

/** Расширение файла для ключа в хранилище: из типа, а у «файлов» из имени (только [a-z0-9]). */
function extFor(contentType: string, fileName: string) {
  const fromType = EXT[contentType];
  if (fromType) return fromType;
  const fromName = /\.([a-z0-9]{1,10})$/i.exec(fileName)?.[1]?.toLowerCase();
  return fromName ?? 'bin';
}

type Db = PrismaService | Prisma.TransactionClient;

/** Событие вебхука Mux (нужные нам поля). */
export interface MuxEvent {
  type: string;
  data: {
    id: string;
    passthrough?: string;
    upload_id?: string;
    asset_id?: string;
    duration?: number;
    playback_ids?: { id: string; policy: string }[];
    tracks?: { type: string; max_width?: number; max_height?: number }[];
    errors?: { type?: string; messages?: string[] };
    /** У событий video.asset.static_rendition.*: разрешение копии, например "720p". */
    resolution?: string;
    name?: string;
    status?: string;
    /** У ассета-записи эфира и событий эфира. */
    live_stream_id?: string;
    stream_key?: string;
  };
}

/** Обработчик событий прямых эфиров (LiveService). true: событие его, MediaService его не трогает. */
export type LiveMuxHandler = (event: MuxEvent) => Promise<boolean>;

@Injectable()
export class MediaService {
  private readonly log = new Logger(MediaService.name);

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    @Inject(VIDEO_PROVIDER)
    private readonly video: MuxVideoProvider | FileVideoProvider,
  ) {}

  private get mux(): MuxVideoProvider | null {
    return this.video.kind === 'mux' ? this.video : null;
  }

  /** Эфиры приходят в тот же вебхук Mux. LiveService регистрируется здесь при старте. */
  private liveHandler: LiveMuxHandler | null = null;
  setLiveHandler(handler: LiveMuxHandler) {
    this.liveHandler = handler;
  }

  /** Шаг 1: автор просит место для файла и получает ссылку для PUT. */
  async createUpload(
    viewer: Viewer,
    input: CreateUploadInput,
  ): Promise<UploadTicket> {
    const creatorId = requireCreator(viewer);
    const media = await this.db.media.create({
      data: {
        creatorId,
        kind: input.kind,
        contentType: input.contentType,
        sizeBytes: BigInt(input.sizeBytes),
        fileName: input.fileName,
        durationSec:
          input.kind === 'audio' ? (input.durationSec ?? null) : null,
      },
    });
    const mux = input.kind === 'video' ? this.mux : null;
    if (mux) {
      const up = await mux.createUpload(media.id);
      const saved = await this.db.media.update({
        where: { id: media.id },
        data: { muxUploadId: up.uploadId },
      });
      // Mux принимает файл без заголовков; Content-Type не нужен.
      return {
        media: await this.view(saved),
        upload: { url: up.url, method: 'PUT', headers: {} },
      };
    }
    const storageKey = `creators/${creatorId}/${media.id}.${extFor(input.contentType, input.fileName)}`;
    const saved = await this.db.media.update({
      where: { id: media.id },
      data: { storageKey },
    });
    const put = await this.storage.presignPut(storageKey, input.contentType);
    return {
      media: await this.view(saved),
      upload: { url: put.url, method: 'PUT', headers: put.headers },
    };
  }

  /** Шаг 2: клиент загрузил файл. Фото готово сразу, видео в Mux ждёт вебхука. */
  async complete(viewer: Viewer, mediaId: string) {
    const media = await this.own(viewer, mediaId);
    if (media.status !== 'uploading') return this.view(media);
    if (media.muxUploadId) {
      const saved = await this.db.media.updateMany({
        where: { id: media.id, status: 'uploading' },
        data: { status: 'processing' },
      });
      return this.view(
        saved.count
          ? { ...media, status: 'processing' }
          : await this.own(viewer, mediaId),
      );
    }
    const size = media.storageKey
      ? await this.storage.size(media.storageKey)
      : null;
    if (size === null) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        'upload_missing',
        'Файл ещё не загружен',
      );
    }
    if (size > MEDIA_LIMITS[media.kind].maxBytes) {
      await this.storage.delete(media.storageKey!);
      await this.db.media.update({
        where: { id: media.id },
        data: { status: 'errored', errorMessage: 'too_large' },
      });
      throw badRequest('too_large', 'Файл больше допустимого размера');
    }
    return this.view(
      await this.db.media.update({
        where: { id: media.id },
        data: { status: 'ready', sizeBytes: BigInt(size) },
      }),
    );
  }

  async get(viewer: Viewer, mediaId: string) {
    return this.view(await this.own(viewer, mediaId));
  }

  async remove(viewer: Viewer, mediaId: string) {
    const media = await this.own(viewer, mediaId);
    // Файл из отправленного сообщения мог купить подписчик: удаляется только вместе с сообщением.
    if (media.messageContentId) throw conflict('media_in_message');
    await this.db.media.delete({ where: { id: media.id } });
    await this.purge([media]);
  }

  /**
   * Прикрепляет файлы к посту в заданном порядке. Файлы, которые были в посте
   * и больше не нужны, удаляются вместе с объектами в хранилище и в Mux.
   * Возвращает удалённые записи: внешнюю очистку делаем после коммита транзакции.
   */
  async attach(
    tx: Db,
    creatorId: string,
    postId: string,
    mediaIds: string[],
  ): Promise<Media[]> {
    if (new Set(mediaIds).size !== mediaIds.length) {
      throw badRequest('validation_error', 'mediaIds: повторяются');
    }
    const found = await tx.media.findMany({ where: { id: { in: mediaIds } } });
    const byId = new Map(found.map((m) => [m.id, m]));
    for (const id of mediaIds) {
      const m = byId.get(id);
      if (
        !m ||
        m.creatorId !== creatorId ||
        m.messageContentId ||
        m.lessonId ||
        (m.postId && m.postId !== postId)
      ) {
        throw badRequest('invalid_media', `Файл ${id} недоступен`);
      }
      if (m.status === 'errored') {
        throw badRequest('invalid_media', `Файл ${id} не загрузился`);
      }
    }
    // Обложка не может одновременно быть вложением.
    await this.assertNotCover(tx, mediaIds);
    const dropped = await tx.media.findMany({
      where: { postId, id: { notIn: mediaIds } },
    });
    if (dropped.length) {
      await tx.media.deleteMany({
        where: { id: { in: dropped.map((m) => m.id) } },
      });
    }
    await Promise.all(
      mediaIds.map((id, position) =>
        tx.media.update({ where: { id }, data: { postId, position } }),
      ),
    );
    return dropped;
  }

  /**
   * Ставит или убирает обложку поста. Обложка: загруженная автором картинка, не вложение поста.
   * Возвращает прежнюю обложку, если она заменена: её файл удаляем после коммита.
   */
  async setCover(
    tx: Db,
    creatorId: string,
    postId: string,
    mediaId: string | null,
  ): Promise<Media[]> {
    const post = await tx.post.findUniqueOrThrow({
      where: { id: postId },
      select: { coverMediaId: true },
    });
    if (post.coverMediaId === mediaId) return [];
    if (mediaId) {
      const m = await tx.media.findUnique({
        where: { id: mediaId },
        include: {
          coverOf: { select: { id: true } },
          courseCoverOf: { select: { id: true } },
        },
      });
      if (
        !m ||
        m.creatorId !== creatorId ||
        m.messageContentId ||
        m.postId ||
        m.lessonId ||
        m.courseCoverOf ||
        (m.coverOf && m.coverOf.id !== postId)
      )
        throw badRequest('invalid_media', `Файл ${mediaId} недоступен`);
      if (m.kind !== 'image')
        throw badRequest('invalid_media', 'Обложка должна быть картинкой');
      if (m.status === 'errored')
        throw badRequest('invalid_media', `Файл ${mediaId} не загрузился`);
    }
    await tx.post.update({
      where: { id: postId },
      data: { coverMediaId: mediaId },
    });
    if (!post.coverMediaId) return [];
    const old = await tx.media.findUnique({ where: { id: post.coverMediaId } });
    if (!old) return [];
    await tx.media.delete({ where: { id: old.id } });
    return [old];
  }

  /** Обложка (поста или курса) не может одновременно быть вложением. */
  private async assertNotCover(tx: Db, mediaIds: string[]) {
    if (!mediaIds.length) return;
    const [posts, courses] = await Promise.all([
      tx.post.count({ where: { coverMediaId: { in: mediaIds } } }),
      tx.course.count({ where: { coverMediaId: { in: mediaIds } } }),
    ]);
    if (posts + courses)
      throw badRequest('invalid_media', 'Обложку нельзя добавить во вложения');
  }

  /**
   * Прикрепляет файлы к уроку курса в заданном порядке, как attach для поста.
   * Возвращает убранные из урока файлы: их удаляем после коммита.
   */
  async attachToLesson(
    tx: Db,
    creatorId: string,
    lessonId: string,
    mediaIds: string[],
  ): Promise<Media[]> {
    if (new Set(mediaIds).size !== mediaIds.length) {
      throw badRequest('validation_error', 'mediaIds: повторяются');
    }
    const found = await tx.media.findMany({ where: { id: { in: mediaIds } } });
    const byId = new Map(found.map((m) => [m.id, m]));
    for (const id of mediaIds) {
      const m = byId.get(id);
      if (
        !m ||
        m.creatorId !== creatorId ||
        m.messageContentId ||
        m.postId ||
        (m.lessonId && m.lessonId !== lessonId)
      )
        throw badRequest('invalid_media', `Файл ${id} недоступен`);
      if (m.status === 'errored')
        throw badRequest('invalid_media', `Файл ${id} не загрузился`);
    }
    await this.assertNotCover(tx, mediaIds);
    const dropped = await tx.media.findMany({
      where: { lessonId, id: { notIn: mediaIds } },
    });
    if (dropped.length)
      await tx.media.deleteMany({
        where: { id: { in: dropped.map((m) => m.id) } },
      });
    await Promise.all(
      mediaIds.map((id, position) =>
        tx.media.update({ where: { id }, data: { lessonId, position } }),
      ),
    );
    return dropped;
  }

  /**
   * Прикрепляет файлы к личному сообщению или рассылке. Отправленное сообщение не меняется,
   * поэтому файлы должны быть готовы сразу.
   */
  async attachToMessage(
    tx: Db,
    creatorId: string,
    messageContentId: string,
    mediaIds: string[],
  ) {
    if (!mediaIds.length) return;
    if (new Set(mediaIds).size !== mediaIds.length)
      throw badRequest('validation_error', 'mediaIds: повторяются');
    await this.assertNotCover(tx, mediaIds);
    for (const [position, id] of mediaIds.entries()) {
      // Условие в самом UPDATE: один файл не попадёт в два сообщения при двойном нажатии.
      const res = await tx.media.updateMany({
        where: {
          id,
          creatorId,
          status: 'ready',
          postId: null,
          lessonId: null,
          messageContentId: null,
        },
        data: { messageContentId, position },
      });
      if (!res.count)
        throw badRequest('invalid_media', `Файл ${id} недоступен`);
    }
  }

  /** Обложка курса: как у поста. Возвращает заменённую обложку для удаления после коммита. */
  async setCourseCover(
    tx: Db,
    creatorId: string,
    courseId: string,
    mediaId: string | null,
  ): Promise<Media[]> {
    const course = await tx.course.findUniqueOrThrow({
      where: { id: courseId },
      select: { coverMediaId: true },
    });
    if (course.coverMediaId === mediaId) return [];
    if (mediaId) {
      const m = await tx.media.findUnique({
        where: { id: mediaId },
        include: {
          coverOf: { select: { id: true } },
          courseCoverOf: { select: { id: true } },
        },
      });
      if (
        !m ||
        m.creatorId !== creatorId ||
        m.messageContentId ||
        m.postId ||
        m.lessonId ||
        m.coverOf ||
        (m.courseCoverOf && m.courseCoverOf.id !== courseId)
      )
        throw badRequest('invalid_media', `Файл ${mediaId} недоступен`);
      if (m.kind !== 'image')
        throw badRequest('invalid_media', 'Обложка должна быть картинкой');
      if (m.status === 'errored')
        throw badRequest('invalid_media', `Файл ${mediaId} не загрузился`);
    }
    await tx.course.update({
      where: { id: courseId },
      data: { coverMediaId: mediaId },
    });
    if (!course.coverMediaId) return [];
    const old = await tx.media.findUnique({
      where: { id: course.coverMediaId },
    });
    if (!old) return [];
    await tx.media.delete({ where: { id: old.id } });
    return [old];
  }

  /** Удаляет файлы во внешних сервисах. Ошибки только логируем: запись в БД уже удалена. */
  async purge(items: Media[]) {
    await Promise.all(
      items.map(async (m) => {
        try {
          if (m.storageKey) await this.storage.delete(m.storageKey);
          if (this.mux && m.muxAssetId)
            await this.mux.deleteAsset(m.muxAssetId);
          else if (this.mux && m.muxUploadId)
            await this.mux.cancelUpload(m.muxUploadId);
        } catch (err) {
          this.log.warn(`Не удалось удалить файл ${m.id}: ${String(err)}`);
        }
      }),
    );
  }

  /** Медиа в ответе API с подписанными ссылками. Только для тех, у кого есть доступ. */
  async view(m: Media, now = new Date()): Promise<MediaView> {
    const expiresAt = new Date(now.getTime() + MEDIA_URL_TTL_SEC * 1000);
    const base: MediaView = {
      id: m.id,
      kind: m.kind,
      status: m.status,
      contentType: m.contentType,
      fileName: m.fileName,
      sizeBytes: Number(m.sizeBytes),
      width: m.width,
      height: m.height,
      durationSec: m.durationSec,
      url: null,
      streamUrl: null,
      posterUrl: null,
      expiresAt: null,
    };
    if (m.status !== 'ready') return base;
    if (m.muxPlaybackId && this.mux) {
      return {
        ...base,
        ...this.mux.playback(m.muxPlaybackId, expiresAt),
        expiresAt: expiresAt.toISOString(),
      };
    }
    if (m.storageKey) {
      return {
        ...base,
        // Файл отдаём только на скачивание, под исходным именем.
        url: await this.storage.presignGet(
          m.storageKey,
          MEDIA_URL_TTL_SEC,
          m.kind === 'file' ? m.fileName : undefined,
        ),
        expiresAt: expiresAt.toISOString(),
      };
    }
    return base;
  }

  /**
   * Ссылка на файл видео для скачивания в приложение. null: Mux ещё готовит MP4-копию
   * (для старых видео копию заказываем здесь же), клиент попросит позже.
   */
  async downloadLink(m: Media, ttlSec: number, now = new Date()) {
    if (m.kind !== 'video' || m.status !== 'ready') return null;
    const expiresAt = new Date(now.getTime() + ttlSec * 1000);
    if (m.muxPlaybackId && this.mux) {
      if (!m.muxDownloadRendition) {
        if (m.muxAssetId)
          await this.mux.requestDownloadRenditions(m.muxAssetId);
        return null;
      }
      return {
        url: this.mux.downloadUrl(
          m.muxPlaybackId,
          m.muxDownloadRendition,
          expiresAt,
        ),
        expiresAt,
      };
    }
    if (m.storageKey) {
      return {
        url: await this.storage.presignGet(m.storageKey, ttlSec),
        expiresAt,
      };
    }
    return null;
  }

  async handleMuxEvent(event: MuxEvent) {
    // Записи эфиров и события эфиров разбирает LiveService (иначе ассет записи удалился бы как «ничей»).
    if (this.liveHandler && (await this.liveHandler(event))) return;
    const d = event.data;
    switch (event.type) {
      case 'video.upload.asset_created':
        await this.db.media.updateMany({
          where: { muxUploadId: d.id },
          data: { muxAssetId: d.asset_id },
        });
        return;
      case 'video.upload.errored':
      case 'video.upload.cancelled':
        await this.db.media.updateMany({
          where: { muxUploadId: d.id, status: { not: 'ready' } },
          data: { status: 'errored', errorMessage: event.type },
        });
        return;
      case 'video.asset.ready': {
        const playback = d.playback_ids?.find((p) => p.policy === 'signed');
        const track = d.tracks?.find((t) => t.type === 'video');
        const res = await this.db.media.updateMany({
          where: this.assetWhere(d),
          data: {
            status: playback ? 'ready' : 'errored',
            errorMessage: playback ? null : 'no_signed_playback_id',
            muxAssetId: d.id,
            muxPlaybackId: playback?.id ?? null,
            durationSec: d.duration ?? null,
            width: track?.max_width ?? null,
            height: track?.max_height ?? null,
          },
        });
        // Файл удалили, пока Mux его обрабатывал: удаляем и сам ассет.
        if (!res.count && this.mux) await this.mux.deleteAsset(d.id);
        return;
      }
      case 'video.asset.static_rendition.ready': {
        const resolution =
          d.resolution ?? d.name?.replace(/\.mp4$/, '') ?? null;
        if (!resolution || !d.asset_id) return;
        // 720p лучше 480p: 480p записываем, только если 720p ещё нет.
        await this.db.media.updateMany({
          where: {
            muxAssetId: d.asset_id,
            ...(resolution === '720p' ? {} : { muxDownloadRendition: null }),
          },
          data: { muxDownloadRendition: resolution },
        });
        return;
      }
      case 'video.asset.errored':
        await this.db.media.updateMany({
          where: this.assetWhere(d),
          data: {
            status: 'errored',
            muxAssetId: d.id,
            errorMessage: d.errors?.messages?.join('; ') ?? 'mux_error',
          },
        });
        return;
      default:
        return; // остальные события нам не нужны
    }
  }

  private assetWhere(d: MuxEvent['data']): Prisma.MediaWhereInput {
    return d.passthrough
      ? { id: d.passthrough }
      : d.upload_id
        ? { muxUploadId: d.upload_id }
        : { muxAssetId: d.id };
  }

  private async own(viewer: Viewer, mediaId: string) {
    const creatorId = requireCreator(viewer);
    const media = await this.db.media.findUnique({ where: { id: mediaId } });
    if (!media || media.creatorId !== creatorId) throw notFound('Файл');
    return media;
  }
}
