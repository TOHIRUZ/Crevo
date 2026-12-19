import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  type RawBodyRequest,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  type CreateUploadInput,
  MEDIA_LIMITS,
  createUploadSchema,
} from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { badRequest, forbidden, notFound } from '../common/errors.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { MediaService, type MuxEvent } from './media.service.js';
import {
  LocalStorage,
  OBJECT_STORAGE,
  type ObjectStorage,
  attachmentDisposition,
} from './storage.js';
import {
  type FileVideoProvider,
  type MuxVideoProvider,
  VIDEO_PROVIDER,
} from './video.js';

@Controller()
export class MediaController {
  constructor(@Inject(MediaService) private readonly media: MediaService) {}

  /** Шаг 1: получить ссылку для загрузки. Дальше PUT файла на upload.url. */
  @Post('media/uploads')
  @UseGuards(AuthGuard)
  createUpload(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(createUploadSchema)) body: CreateUploadInput,
  ) {
    return this.media.createUpload(viewer, body);
  }

  /** Шаг 2: сообщить, что файл загружен. */
  @Post('media/:id/complete')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  complete(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.media.complete(viewer, id);
  }

  /** Статус файла (видео обрабатывается): клиент опрашивает, пока не станет ready. */
  @Get('media/:id')
  @UseGuards(AuthGuard)
  get(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.media.get(viewer, id);
  }

  @Delete('media/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async remove(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    await this.media.remove(viewer, id);
  }
}

/** Вебхук Mux: video.asset.ready и ошибки. Адрес задаётся в кабинете Mux. */
@Controller('webhooks')
export class MuxWebhookController {
  constructor(
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(VIDEO_PROVIDER)
    private readonly video: MuxVideoProvider | FileVideoProvider,
  ) {}

  @Post('mux')
  @HttpCode(200)
  async mux(
    @Req() req: RawBodyRequest<Request>,
    @Headers('mux-signature') signature: string | undefined,
  ) {
    if (this.video.kind !== 'mux') throw notFound('Вебхук');
    if (!req.rawBody || !this.video.verifyWebhook(req.rawBody, signature)) {
      throw forbidden('bad_signature');
    }
    await this.media.handleMuxEvent(req.body as MuxEvent);
    return { ok: true };
  }
}

/** Загрузка и выдача файлов по подписанным ссылкам, когда S3 не настроен. */
@Controller('media/local')
export class MediaLocalController {
  constructor(
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  private local() {
    if (!(this.storage instanceof LocalStorage)) throw notFound('Файл');
    return this.storage;
  }

  @Put(':key')
  @HttpCode(200)
  async put(
    @Param('key') key: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Req() req: Request,
  ) {
    const storage = this.local();
    if (!storage.verify('PUT', key, exp, sig)) throw forbidden('bad_signature');
    try {
      await storage.write(key, req, MEDIA_LIMITS.video.maxBytes);
    } catch (err) {
      if ((err as Error).message === 'too_large') throw badRequest('too_large');
      throw err;
    }
    return { ok: true };
  }

  @Get(':key')
  get(
    @Param('key') key: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Query('download') download: string | undefined,
    @Res() res: Response,
  ) {
    const storage = this.local();
    if (!storage.verify('GET', key, exp, sig)) throw forbidden('bad_signature');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    // Файл для скачивания: не даём браузеру открыть его как страницу.
    if (download !== undefined) {
      res.setHeader('Content-Disposition', attachmentDisposition(download));
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
    // sendFile отдаёт Content-Type по расширению и поддерживает Range (перемотка видео).
    // dotfiles: папка по умолчанию .media, без allow express отвечает 404.
    res.sendFile(storage.pathFor(key), { dotfiles: 'allow' }, (err) => {
      if (err && !res.headersSent) res.status(404).end();
    });
  }
}
