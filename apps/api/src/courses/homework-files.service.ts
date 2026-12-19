// Файлы учеников к домашним заданиям (фото, PDF). Лежат в том же хранилище, что и фото авторов,
// под ключом homework/<userId>/<id>.<ext>; ссылки подписаны и живут 6 часов.
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  HOMEWORK_LIMITS,
  type HomeworkFileView,
  type HomeworkUploadInput,
  type HomeworkUploadTicket,
} from '@crevo/shared';
import { ApiError, badRequest, notFound } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import type { HomeworkFile } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OBJECT_STORAGE, type ObjectStorage } from '../media/storage.js';

const LINK_TTL_SEC = 6 * 60 * 60;
/** Сколько загруженных, но ещё не сданных файлов может висеть у ученика. */
const MAX_PENDING = 30;

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};

@Injectable()
export class HomeworkFilesService {
  private readonly log = new Logger(HomeworkFilesService.name);

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async createUpload(
    viewer: Viewer,
    input: HomeworkUploadInput,
  ): Promise<HomeworkUploadTicket> {
    const pending = await this.db.homeworkFile.count({
      where: { userId: viewer.userId, submissionId: null },
    });
    if (pending >= MAX_PENDING) throw badRequest('too_many_uploads');
    const created = await this.db.homeworkFile.create({
      data: {
        userId: viewer.userId,
        contentType: input.contentType,
        sizeBytes: input.sizeBytes,
        fileName: input.fileName,
        storageKey: '',
      },
    });
    const storageKey = `homework/${viewer.userId}/${created.id}.${EXT[input.contentType] ?? 'bin'}`;
    const file = await this.db.homeworkFile.update({
      where: { id: created.id },
      data: { storageKey },
    });
    const put = await this.storage.presignPut(storageKey, input.contentType);
    return {
      file: await this.view(file),
      upload: { url: put.url, method: 'PUT', headers: put.headers },
    };
  }

  async complete(viewer: Viewer, fileId: string): Promise<HomeworkFileView> {
    const file = await this.db.homeworkFile.findUnique({
      where: { id: fileId },
    });
    if (!file || file.userId !== viewer.userId) throw notFound('Файл');
    if (file.uploaded) return this.view(file);
    const size = await this.storage.size(file.storageKey);
    if (size === null)
      throw new ApiError(
        HttpStatus.CONFLICT,
        'upload_missing',
        'Файл ещё не загружен',
      );
    if (size > HOMEWORK_LIMITS.maxBytes) {
      await this.db.homeworkFile.delete({ where: { id: file.id } });
      await this.purge([file]);
      throw badRequest('too_large', 'Файл больше допустимого размера');
    }
    return this.view(
      await this.db.homeworkFile.update({
        where: { id: file.id },
        data: { uploaded: true, sizeBytes: size },
      }),
    );
  }

  async view(f: HomeworkFile): Promise<HomeworkFileView> {
    return {
      id: f.id,
      fileName: f.fileName,
      contentType: f.contentType,
      sizeBytes: f.sizeBytes,
      url: f.uploaded
        ? await this.storage.presignGet(f.storageKey, LINK_TTL_SEC)
        : null,
    };
  }

  /** Удалить объекты из хранилища (строки в базе уже удалены). Ошибки только в лог. */
  async purge(files: Pick<HomeworkFile, 'storageKey'>[]) {
    await Promise.all(
      files
        .filter((f) => f.storageKey)
        .map((f) =>
          this.storage
            .delete(f.storageKey)
            .catch((err: unknown) =>
              this.log.warn(`Файл ДЗ ${f.storageKey}: ${String(err)}`),
            ),
        ),
    );
  }
}
