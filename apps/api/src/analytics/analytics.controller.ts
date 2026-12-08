import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { type AnalyticsPeriod, analyticsQuerySchema } from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { AnalyticsService } from './analytics.service.js';

@Controller()
@UseGuards(AuthGuard)
export class AnalyticsController {
  constructor(
    @Inject(AnalyticsService) private readonly analytics: AnalyticsService,
  ) {}

  /** Аналитика автора за 7, 30 или 90 дней (по умолчанию 30). */
  @Get('creators/me/analytics')
  get(
    @CurrentViewer() viewer: Viewer,
    @Query(new ZodPipe(analyticsQuerySchema)) query: { days: AnalyticsPeriod },
  ) {
    return this.analytics.creator(viewer, query.days);
  }
}
