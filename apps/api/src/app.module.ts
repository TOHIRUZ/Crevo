import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ActivityModule } from './activity/activity.module.js';
import { AdminModule } from './admin/admin.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { AccountModule } from './account/account.module.js';
import { AuthModule } from './auth/auth.module.js';
import { PrismaExceptionFilter } from './common/prisma-exception.filter.js';
import { CoursesModule } from './courses/courses.module.js';
import { CreatorsModule } from './creators/creators.module.js';
import { HealthModule } from './health/health.module.js';
import { MailModule } from './mail/mail.module.js';
import { MediaModule } from './media/media.module.js';
import { MessagesModule } from './messages/messages.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { PayoutsModule } from './payouts/payouts.module.js';
import { PollsModule } from './polls/polls.module.js';
import { LiveModule } from './live/live.module.js';
import { PostsModule } from './posts/posts.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RetentionModule } from './retention/retention.module.js';
import { SeoModule } from './seo/seo.module.js';
import { SubscriptionsModule } from './subscriptions/subscriptions.module.js';

@Module({
  imports: [
    PrismaModule,
    ActivityModule,
    PaymentsModule,
    PayoutsModule,
    AuthModule,
    AccountModule,
    HealthModule,
    CreatorsModule,
    SubscriptionsModule,
    RetentionModule,
    MediaModule,
    PostsModule,
    CoursesModule,
    PollsModule,
    LiveModule,
    MessagesModule,
    NotificationsModule,
    AnalyticsModule,
    SeoModule,
    AdminModule,
    MailModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: PrismaExceptionFilter }],
})
export class AppModule {}
