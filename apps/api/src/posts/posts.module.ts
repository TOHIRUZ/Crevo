import { Module } from '@nestjs/common';
import { EngagementController } from './engagement.controller.js';
import { EngagementService } from './engagement.service.js';
import { PostsController } from './posts.controller.js';
import { PostsService } from './posts.service.js';
import { WatchController } from './watch.controller.js';
import { WatchService } from './watch.service.js';

@Module({
  controllers: [PostsController, EngagementController, WatchController],
  providers: [PostsService, EngagementService, WatchService],
})
export class PostsModule {}
