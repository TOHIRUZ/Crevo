import { Global, Module } from '@nestjs/common';
import { createObjectStorage, createVideoProvider } from './media.config.js';
import {
  MediaController,
  MediaLocalController,
  MuxWebhookController,
} from './media.controller.js';
import { MediaService } from './media.service.js';
import { OBJECT_STORAGE } from './storage.js';
import { VIDEO_PROVIDER } from './video.js';

/** Фото и видео авторов. Глобальный: PostsService прикрепляет файлы к постам. */
@Global()
@Module({
  controllers: [MediaController, MuxWebhookController, MediaLocalController],
  providers: [
    MediaService,
    { provide: OBJECT_STORAGE, useFactory: createObjectStorage },
    { provide: VIDEO_PROVIDER, useFactory: createVideoProvider },
  ],
  exports: [MediaService, OBJECT_STORAGE, VIDEO_PROVIDER],
})
export class MediaModule {}
