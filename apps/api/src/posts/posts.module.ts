import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { DownloadsController } from './downloads.controller.js';
import { DownloadsService } from './downloads.service.js';
import { EngagementController } from './engagement.controller.js';
import { EngagementService } from './engagement.service.js';
import { PostsController } from './posts.controller.js';
import { PostsService } from './posts.service.js';
import { WatchController } from './watch.controller.js';
import { WatchService } from './watch.service.js';

@Module({
  imports: [NotificationsModule],
  controllers: [
    PostsController,
    EngagementController,
    WatchController,
    DownloadsController,
  ],
  providers: [PostsService, EngagementService, WatchService, DownloadsService],
})
export class PostsModule {}
