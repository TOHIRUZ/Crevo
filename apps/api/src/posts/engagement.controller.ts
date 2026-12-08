import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type CreateCommentInput,
  type SetReactionInput,
  createCommentSchema,
  setReactionSchema,
} from '@crevo/shared';
import { AuthGuard, OptionalAuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { EngagementService } from './engagement.service.js';

@Controller()
export class EngagementController {
  constructor(
    @Inject(EngagementService) private readonly engagement: EngagementService,
  ) {}

  /** Поставить лайк/дизлайк или снять оценку (value: null). Возвращает новые счётчики. */
  @Put('posts/:id/reaction')
  @UseGuards(AuthGuard)
  react(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(setReactionSchema)) body: SetReactionInput,
  ) {
    return this.engagement.setReaction(viewer, id, body.value);
  }

  @Get('posts/:id/comments')
  @UseGuards(OptionalAuthGuard)
  list(
    @CurrentViewer() viewer: Viewer | null,
    @Param('id') id: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.engagement.list(viewer, id, cursor, limit);
  }

  @Post('posts/:id/comments')
  @UseGuards(AuthGuard)
  create(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(createCommentSchema)) body: CreateCommentInput,
  ) {
    return this.engagement.create(viewer, id, body);
  }

  @Delete('comments/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async remove(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    await this.engagement.remove(viewer, id);
  }
}
