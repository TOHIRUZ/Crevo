import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { BroadcastsService } from './broadcasts.service.js';
import { MessagesController } from './messages.controller.js';
import { MessagesService } from './messages.service.js';

/** Личные сообщения автора и подписчика, платные сообщения, рассылка подписчикам. */
@Module({
  imports: [NotificationsModule],
  controllers: [MessagesController],
  providers: [MessagesService, BroadcastsService],
  exports: [MessagesService],
})
export class MessagesModule {}
