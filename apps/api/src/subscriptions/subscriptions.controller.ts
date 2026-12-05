import {
  Controller,
  Get,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import type { Viewer } from '../domain/access.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Controller()
@UseGuards(AuthGuard)
export class SubscriptionsController {
  constructor(
    @Inject(SubscriptionsService) private readonly subs: SubscriptionsService,
  ) {}

  /** Оформить подписку или сменить тариф у того же автора. */
  @Post('tiers/:id/subscribe')
  subscribe(@CurrentViewer() viewer: Viewer, @Param('id') tierId: string) {
    return this.subs.subscribe(viewer.userId, tierId);
  }

  @Get('me/subscriptions')
  mine(@CurrentViewer() viewer: Viewer) {
    return this.subs.listMine(viewer.userId);
  }

  @Post('subscriptions/:id/cancel')
  cancel(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.subs.cancel(viewer.userId, id);
  }

  @Post('subscriptions/:id/resume')
  resume(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.subs.resume(viewer.userId, id);
  }
}
