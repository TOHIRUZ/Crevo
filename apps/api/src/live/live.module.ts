import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { LiveController } from './live.controller.js';
import { LiveService } from './live.service.js';

/** Закрытые прямые эфиры: Mux Live, доступ по правилам постов, чат, пуш о начале. */
@Module({
  imports: [NotificationsModule],
  controllers: [LiveController],
  providers: [LiveService],
})
export class LiveModule {}
