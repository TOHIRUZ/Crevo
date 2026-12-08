import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  type RegisterPushDeviceInput,
  type SetCreatorNotifyInput,
  type UnregisterPushDeviceInput,
  type UpdateNotificationSettingsInput,
  registerPushDeviceSchema,
  setCreatorNotifySchema,
  unregisterPushDeviceSchema,
  updateNotificationSettingsSchema,
} from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { NotificationsService } from './notifications.service.js';

@Controller()
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  /** Настройки уведомлений: общий выключатель и колокольчики по авторам. */
  @Get('me/notifications')
  settings(@CurrentViewer() viewer: Viewer) {
    return this.notifications.settings(viewer);
  }

  @Patch('me/notifications')
  update(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(updateNotificationSettingsSchema))
    body: UpdateNotificationSettingsInput,
  ) {
    return this.notifications.update(viewer, body.push);
  }

  /** Колокольчик у подписки на автора. */
  @Put('me/notifications/creators/:creatorId')
  setCreator(
    @CurrentViewer() viewer: Viewer,
    @Param('creatorId') creatorId: string,
    @Body(new ZodPipe(setCreatorNotifySchema)) body: SetCreatorNotifyInput,
  ) {
    return this.notifications.setCreatorNotify(viewer, creatorId, body.enabled);
  }

  /** Приложение после входа сообщает свой токен Expo Push. */
  @Post('me/push-devices')
  @HttpCode(200)
  registerDevice(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(registerPushDeviceSchema)) body: RegisterPushDeviceInput,
  ) {
    return this.notifications.registerDevice(
      viewer,
      body.token,
      body.platform,
      body.lang,
    );
  }

  /** При выходе из аккаунта: пуши на это устройство больше не нужны. */
  @Delete('me/push-devices')
  @HttpCode(200)
  unregisterDevice(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(unregisterPushDeviceSchema))
    body: UnregisterPushDeviceInput,
  ) {
    return this.notifications.unregisterDevice(viewer, body.token);
  }
}
