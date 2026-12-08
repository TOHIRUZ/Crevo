import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { type CheckDownloadsInput, checkDownloadsSchema } from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { DownloadsService } from './downloads.service.js';

@Controller()
@UseGuards(AuthGuard)
export class DownloadsController {
  constructor(
    @Inject(DownloadsService) private readonly downloads: DownloadsService,
  ) {}

  /** Ссылки на видео поста для скачивания в приложение. 409 download_preparing: Mux ещё готовит файл. */
  @Post('posts/:id/download')
  @HttpCode(200)
  download(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.downloads.download(viewer, id);
  }

  /** Какие скачанные посты ещё можно смотреть и до какого времени. */
  @Post('me/downloads/check')
  @HttpCode(200)
  check(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(checkDownloadsSchema)) body: CheckDownloadsInput,
  ) {
    return this.downloads.check(viewer, body.postIds);
  }
}
