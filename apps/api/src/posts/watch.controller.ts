import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { type WatchProgressInput, watchProgressSchema } from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { WatchService } from './watch.service.js';

/** История, «Продолжить просмотр» и «Смотреть позже»: только для вошедших. */
@Controller()
@UseGuards(AuthGuard)
export class WatchController {
  constructor(@Inject(WatchService) private readonly watch: WatchService) {}

  /** Плеер шлёт позицию раз в несколько секунд и при паузе; страница поста шлёт 0 при открытии. */
  @Put('posts/:id/progress')
  progress(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(watchProgressSchema)) body: WatchProgressInput,
    @Req() req: Request,
  ) {
    return this.watch.saveProgress(viewer, id, body, req);
  }

  @Get('me/continue')
  continueWatching(
    @CurrentViewer() viewer: Viewer,
    @Query('limit') limit?: string,
  ) {
    return this.watch.continueWatching(viewer, limit);
  }

  /** «Новое»: непросмотренные свежие видео авторов из подписок. */
  @Get('me/new')
  newVideos(
    @CurrentViewer() viewer: Viewer,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.watch.newVideos(viewer, cursor, limit);
  }

  @Get('me/history')
  history(
    @CurrentViewer() viewer: Viewer,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.watch.history(viewer, cursor, limit);
  }

  @Delete('me/history')
  @HttpCode(204)
  async clearHistory(@CurrentViewer() viewer: Viewer) {
    await this.watch.clearHistory(viewer);
  }

  @Delete('me/history/:postId')
  @HttpCode(204)
  async removeFromHistory(
    @CurrentViewer() viewer: Viewer,
    @Param('postId') postId: string,
  ) {
    await this.watch.removeFromHistory(viewer, postId);
  }

  @Get('me/watch-later')
  watchLater(
    @CurrentViewer() viewer: Viewer,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.watch.watchLater(viewer, cursor, limit);
  }

  @Put('me/watch-later/:postId')
  addWatchLater(
    @CurrentViewer() viewer: Viewer,
    @Param('postId') postId: string,
  ) {
    return this.watch.addWatchLater(viewer, postId);
  }

  @Delete('me/watch-later/:postId')
  removeWatchLater(
    @CurrentViewer() viewer: Viewer,
    @Param('postId') postId: string,
  ) {
    return this.watch.removeWatchLater(viewer, postId);
  }
}
