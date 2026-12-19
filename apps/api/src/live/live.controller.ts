import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type CreateLiveInput,
  type LiveChatInput,
  type UpdateLiveInput,
  createLiveSchema,
  liveChatInputSchema,
  updateLiveSchema,
} from '@crevo/shared';
import { AuthGuard, OptionalAuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { LiveService } from './live.service.js';

@Controller()
export class LiveController {
  constructor(@Inject(LiveService) private readonly live: LiveService) {}

  // Студия автора

  @Post('creators/me/live')
  @UseGuards(AuthGuard)
  create(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(createLiveSchema)) body: CreateLiveInput,
  ) {
    return this.live.create(viewer, body);
  }

  @Get('creators/me/live')
  @UseGuards(AuthGuard)
  studioList(@CurrentViewer() viewer: Viewer) {
    return this.live.studioList(viewer);
  }

  /** С ключом трансляции: только автору. */
  @Get('creators/me/live/:id')
  @UseGuards(AuthGuard)
  studioOne(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.live.studioOne(viewer, id);
  }

  @Patch('creators/me/live/:id')
  @UseGuards(AuthGuard)
  update(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(updateLiveSchema)) body: UpdateLiveInput,
  ) {
    return this.live.update(viewer, id, body);
  }

  /** Только тестовый режим (без Mux): начать эфир кнопкой. */
  @Post('creators/me/live/:id/start')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  start(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.live.startTest(viewer, id);
  }

  @Post('creators/me/live/:id/end')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  end(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.live.end(viewer, id);
  }

  @Post('creators/me/live/:id/reset-key')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  resetKey(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.live.resetKey(viewer, id);
  }

  @Delete('creators/me/live/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async remove(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    await this.live.remove(viewer, id);
  }

  // Зрители

  /** Идущие эфиры и анонсы. ?creator=handle: только этого автора. */
  @Get('live')
  @UseGuards(OptionalAuthGuard)
  list(
    @CurrentViewer() viewer: Viewer | null,
    @Query('creator') creator?: string,
  ) {
    return this.live.list(viewer, creator || undefined);
  }

  @Get('live/:id')
  @UseGuards(OptionalAuthGuard)
  getOne(@CurrentViewer() viewer: Viewer | null, @Param('id') id: string) {
    return this.live.getOne(viewer, id);
  }

  @Post('live/:id/heartbeat')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  heartbeat(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.live.heartbeat(viewer, id);
  }

  @Get('live/:id/chat')
  @UseGuards(OptionalAuthGuard)
  chat(
    @CurrentViewer() viewer: Viewer | null,
    @Param('id') id: string,
    @Query('after') after?: string,
  ) {
    return this.live.chat(viewer, id, after || undefined);
  }

  @Post('live/:id/chat')
  @UseGuards(AuthGuard)
  postChat(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(liveChatInputSchema)) body: LiveChatInput,
  ) {
    return this.live.postChat(viewer, id, body.body);
  }

  @Delete('live/:id/chat/:messageId')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async deleteChat(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
  ) {
    await this.live.deleteChat(viewer, id, messageId);
  }
}
