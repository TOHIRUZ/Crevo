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
  UseGuards,
} from '@nestjs/common';
import {
  type PollInput,
  type PollVoteInput,
  pollInputSchema,
  pollVoteSchema,
} from '@crevo/shared';
import { AuthGuard, OptionalAuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { PollsService } from './polls.service.js';

/** Опросы автора: в посте (для подписчиков) и в курсе (для учеников). */
@Controller()
export class PollsController {
  constructor(@Inject(PollsService) private readonly polls: PollsService) {}

  /** Добавить или заменить опрос в своём посте (пока за него не голосовали). */
  @Put('posts/:id/poll')
  @UseGuards(AuthGuard)
  setPostPoll(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(pollInputSchema)) body: PollInput,
  ) {
    return this.polls.setPostPoll(viewer, id, body);
  }

  @Delete('posts/:id/poll')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async removePostPoll(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
  ) {
    await this.polls.removePostPoll(viewer, id);
  }

  /** Опросы курса для учеников, новые сверху. */
  @Get('courses/:id/polls')
  @UseGuards(OptionalAuthGuard)
  listCourse(@CurrentViewer() viewer: Viewer | null, @Param('id') id: string) {
    return this.polls.listCourse(viewer, id);
  }

  @Post('courses/:id/polls')
  @UseGuards(AuthGuard)
  createCoursePoll(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(pollInputSchema)) body: PollInput,
  ) {
    return this.polls.createCoursePoll(viewer, id, body);
  }

  /** Голос (или новый голос). Пустой optionIds отзывает голос. */
  @Put('polls/:id/vote')
  @UseGuards(AuthGuard)
  vote(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(pollVoteSchema)) body: PollVoteInput,
  ) {
    return this.polls.vote(viewer, id, body.optionIds);
  }

  @Post('polls/:id/close')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  close(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.polls.close(viewer, id);
  }

  @Delete('polls/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async remove(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    await this.polls.remove(viewer, id);
  }
}
