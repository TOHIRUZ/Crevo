import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { ExpoPushSender, PUSH_SENDER } from './push.sender.js';

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    { provide: PUSH_SENDER, useFactory: () => new ExpoPushSender() },
  ],
  exports: [NotificationsService],
})
export class NotificationsModule {}
