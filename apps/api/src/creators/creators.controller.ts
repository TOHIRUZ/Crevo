import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type CreateTierInput,
  type CreatorProfileInput,
  type UpdateCreatorProfileInput,
  type UpdateTierInput,
  createTierSchema,
  creatorProfileInputSchema,
  updateCreatorProfileSchema,
  updateTierSchema,
} from '@crevo/shared';
import { AuthGuard, OptionalAuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { CreatorsService } from './creators.service.js';

@Controller()
export class CreatorsController {
  constructor(
    @Inject(CreatorsService) private readonly creators: CreatorsService,
  ) {}

  @Post('creators')
  @UseGuards(AuthGuard)
  become(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(creatorProfileInputSchema)) body: CreatorProfileInput,
  ) {
    return this.creators.becomeCreator(viewer, body);
  }

  @Patch('creators/me')
  @UseGuards(AuthGuard)
  update(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(updateCreatorProfileSchema))
    body: UpdateCreatorProfileInput,
  ) {
    return this.creators.updateProfile(viewer, body);
  }

  /** Кабинет автора: выбранный режим и сколько чего уже создано. */
  @Get('creators/me/studio')
  @UseGuards(AuthGuard)
  studio(@CurrentViewer() viewer: Viewer) {
    return this.creators.studioSummary(viewer);
  }

  /** Популярные авторы для главной: больше подписчиков и публикаций выше. */
  @Get('creators')
  @Header('Cache-Control', 'public, max-age=120')
  popular(@Query('limit') limit?: string) {
    return this.creators.popular(limit);
  }

  /** Публичная страница автора. Со входом добавляет viewer: своя ли страница и текущая подписка. */
  @Get('creators/:handle')
  @UseGuards(OptionalAuthGuard)
  profile(
    @CurrentViewer() viewer: Viewer | null,
    @Param('handle') handle: string,
  ) {
    return this.creators.publicProfile(handle, viewer);
  }

  @Post('creators/me/tiers')
  @UseGuards(AuthGuard)
  createTier(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(createTierSchema)) body: CreateTierInput,
  ) {
    return this.creators.createTier(viewer, body);
  }

  @Get('tiers/:id')
  tier(@Param('id') id: string) {
    return this.creators.publicTier(id);
  }

  @Patch('tiers/:id')
  @UseGuards(AuthGuard)
  updateTier(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(updateTierSchema)) body: UpdateTierInput,
  ) {
    return this.creators.updateTier(viewer, id, body);
  }
}
