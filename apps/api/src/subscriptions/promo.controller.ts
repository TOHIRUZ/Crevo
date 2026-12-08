import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type CreatePromoCodeInput,
  type UpdatePromoCodeInput,
  createPromoCodeSchema,
  updatePromoCodeSchema,
} from '@crevo/shared';
import { AuthGuard, OptionalAuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { PromoService } from './promo.service.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Controller()
export class PromoController {
  constructor(
    @Inject(PromoService) private readonly promo: PromoService,
    @Inject(SubscriptionsService) private readonly subs: SubscriptionsService,
  ) {}

  /** Сколько и когда спишем: пробный период и промокод. Только для сайта (в приложении цен нет). */
  @Get('tiers/:id/quote')
  @UseGuards(OptionalAuthGuard)
  quote(
    @CurrentViewer() viewer: Viewer | null,
    @Param('id') tierId: string,
    @Query('promo') promo?: string,
  ) {
    return this.subs.quote(viewer?.userId ?? null, tierId, promo);
  }

  @Get('creators/me/promo-codes')
  @UseGuards(AuthGuard)
  list(@CurrentViewer() viewer: Viewer) {
    return this.promo.list(viewer);
  }

  @Post('creators/me/promo-codes')
  @UseGuards(AuthGuard)
  create(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(createPromoCodeSchema)) body: CreatePromoCodeInput,
  ) {
    return this.promo.create(viewer, body);
  }

  @Patch('creators/me/promo-codes/:id')
  @UseGuards(AuthGuard)
  update(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(updatePromoCodeSchema)) body: UpdatePromoCodeInput,
  ) {
    return this.promo.setDisabled(viewer, id, body.disabled);
  }
}
