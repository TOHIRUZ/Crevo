import { Module } from '@nestjs/common';
import { AdminEmailsBootstrap } from './admin-emails.js';
import { AdminAnalyticsService } from './admin-analytics.service.js';
import { AdminController, ReportsController } from './admin.controller.js';
import { AdminGuard } from './admin.guard.js';
import { AdminService } from './admin.service.js';
import { MessagesModule } from '../messages/messages.module.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [MessagesModule],
  controllers: [AdminController, ReportsController],
  providers: [
    AdminService,
    AdminAnalyticsService,
    ReportsService,
    AdminGuard,
    AdminEmailsBootstrap,
  ],
})
export class AdminModule {}
