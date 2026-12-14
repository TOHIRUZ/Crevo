import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ANALYTICS_EXPORTS,
  type AdminRangeInput,
  type AnalyticsExport,
  type CreateReportInput,
  type ModerationReasonInput,
  type ResolveReportInput,
  adminRangeSchema,
  createReportSchema,
  moderationReasonSchema,
  resolveReportSchema,
} from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { badRequest } from '../common/errors.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { AdminAnalyticsService } from './admin-analytics.service.js';
import { AdminGuard } from './admin.guard.js';
import { AdminService } from './admin.service.js';
import { toCsv } from './csv.js';
import { parseRange } from './range.js';
import { ReportsService } from './reports.service.js';

type ListQuery = Record<string, string | undefined>;

/** Жалобы: любой вошедший пользователь. */
@Controller()
@UseGuards(AuthGuard)
export class ReportsController {
  constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Post('reports')
  create(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(createReportSchema)) body: CreateReportInput,
  ) {
    return this.reports.create(viewer, body);
  }
}

/** Админка платформы: только роль admin. */
@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    @Inject(AdminService) private readonly admin: AdminService,
    @Inject(AdminAnalyticsService) private readonly analytics: AdminAnalyticsService,
  ) {}

  /** Вся аналитика платформы за период (?from=YYYY-MM-DD&to=YYYY-MM-DD, дни по Ташкенту). */
  @Get('analytics')
  overview(@Query(new ZodPipe(adminRangeSchema)) q: AdminRangeInput) {
    return this.analytics.overview(parseRange(q));
  }

  /** Выгрузка в CSV (Excel): /admin/analytics/export/:report?from&to */
  @Get('analytics/export/:report')
  async export(
    @Param('report') report: string,
    @Query(new ZodPipe(adminRangeSchema)) q: AdminRangeInput,
    @Res() res: Response,
  ) {
    if (!(ANALYTICS_EXPORTS as readonly string[]).includes(report))
      throw badRequest('validation_error', 'report');
    const r = parseRange(q);
    const rows = await this.exportRows(report as AnalyticsExport, r);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="crevo-${report}-${r.from}_${r.to}.csv"`,
    );
    res.send(toCsv(rows));
  }

  private async exportRows(
    report: AnalyticsExport,
    r: ReturnType<typeof parseRange>,
  ): Promise<object[]> {
    switch (report) {
      case 'series':
        return (await this.analytics.collect(r)).series;
      case 'creators':
        return this.analytics.creators(r, null);
      case 'posts':
        return this.analytics.posts(r, 1000);
      case 'payments':
        return this.analytics.paymentsExport(r);
      case 'users':
        return this.analytics.usersExport(r);
      case 'devices':
        return this.analytics.devices(r);
      case 'geo':
        return this.analytics.geo(r, 1000);
      case 'cohorts':
        return (await this.analytics.cohorts(r)).map((c) => {
          const row: Record<string, unknown> = { month: c.month, size: c.size };
          c.retention.forEach((v, k) => (row[`m${k}`] = Math.round(v * 1000) / 10));
          return row;
        });
    }
  }

  // ---------- Пользователи ----------

  @Get('users')
  users(@Query() q: ListQuery) {
    return this.admin.users(q);
  }

  @Get('users/:id')
  user(@Param('id') id: string) {
    return this.admin.user(id);
  }

  @Post('users/:id/block')
  @HttpCode(200)
  block(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(moderationReasonSchema)) body: ModerationReasonInput,
  ) {
    return this.admin.block(viewer, id, body.reason);
  }

  @Post('users/:id/unblock')
  @HttpCode(200)
  unblock(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.admin.unblock(viewer, id);
  }

  @Get('creators')
  creators(@Query() q: ListQuery) {
    return this.admin.creators(q);
  }

  // ---------- Контент ----------

  @Get('posts')
  posts(@Query() q: ListQuery) {
    return this.admin.posts(q);
  }

  @Post('posts/:id/hide')
  @HttpCode(200)
  hide(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(moderationReasonSchema)) body: ModerationReasonInput,
  ) {
    return this.admin.hidePost(viewer, id, body.reason);
  }

  @Post('posts/:id/unhide')
  @HttpCode(200)
  unhide(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.admin.unhidePost(viewer, id);
  }

  @Get('comments')
  comments(@Query() q: ListQuery) {
    return this.admin.comments(q);
  }

  @Delete('comments/:id')
  deleteComment(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.admin.deleteComment(viewer, id);
  }

  @Get('reports')
  reports(@Query() q: ListQuery) {
    return this.admin.reports(q);
  }

  @Post('reports/:id/resolve')
  @HttpCode(200)
  resolve(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(resolveReportSchema)) body: ResolveReportInput,
  ) {
    return this.admin.resolveReport(viewer, id, body.action, body.note);
  }

  // ---------- Деньги ----------

  @Get('subscriptions')
  subscriptions(@Query() q: ListQuery) {
    return this.admin.subscriptions(q);
  }

  @Get('payments')
  payments(@Query() q: ListQuery) {
    return this.admin.payments(q);
  }

  @Get('audit')
  audit(@Query() q: ListQuery) {
    return this.admin.audit(q);
  }
}
