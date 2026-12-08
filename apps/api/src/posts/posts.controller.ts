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
  type CreatePostInput,
  type UpdatePostInput,
  createPostSchema,
  postKindFilterSchema,
  updatePostSchema,
} from '@crevo/shared';
import { AuthGuard, OptionalAuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { PostsService } from './posts.service.js';

@Controller()
export class PostsController {
  constructor(@Inject(PostsService) private readonly posts: PostsService) {}

  @Post('posts')
  @UseGuards(AuthGuard)
  create(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(createPostSchema)) body: CreatePostInput,
  ) {
    return this.posts.create(viewer, body);
  }

  @Patch('posts/:id')
  @UseGuards(AuthGuard)
  update(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(updatePostSchema)) body: UpdatePostInput,
  ) {
    return this.posts.update(viewer, id, body);
  }

  @Delete('posts/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async remove(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    await this.posts.remove(viewer, id);
  }

  /** Главная видеоплатформы: новые посты всех авторов, поиск ?q= и фильтр ?kind=video|photo|text. */
  @Get('explore')
  @UseGuards(OptionalAuthGuard)
  explore(
    @CurrentViewer() viewer: Viewer | null,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('q') q?: string,
    @Query('kind') kind?: string,
  ) {
    const parsed = postKindFilterSchema.safeParse(kind);
    return this.posts.explore(viewer, {
      cursor,
      limit,
      q,
      kind: parsed.success ? parsed.data : undefined,
    });
  }

  /** Список «Следующее» рядом с плеером. */
  @Get('posts/:id/related')
  @UseGuards(OptionalAuthGuard)
  related(
    @CurrentViewer() viewer: Viewer | null,
    @Param('id') id: string,
    @Query('limit') limit?: string,
  ) {
    return this.posts.related(viewer, id, limit);
  }

  @Get('posts/:id')
  @UseGuards(OptionalAuthGuard)
  getOne(@CurrentViewer() viewer: Viewer | null, @Param('id') id: string) {
    return this.posts.getOne(viewer, id);
  }

  /** Лента: посты авторов, на которых зритель подписан (и своих), новые сверху. */
  @Get('me/feed')
  @UseGuards(AuthGuard)
  feed(
    @CurrentViewer() viewer: Viewer,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.posts.feed(viewer, cursor, limit);
  }

  @Get('creators/:handle/posts')
  @UseGuards(OptionalAuthGuard)
  list(
    @CurrentViewer() viewer: Viewer | null,
    @Param('handle') handle: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.posts.listByCreator(viewer, handle, cursor, limit);
  }
}
