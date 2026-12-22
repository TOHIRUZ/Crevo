import { Body, Controller, Get, Inject, Put, UseGuards } from '@nestjs/common';
import { type SetWinbackInput, setWinbackSchema } from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { RetentionService } from './retention.service.js';

@Controller()
@UseGuards(AuthGuard)
export class RetentionController {
  constructor(
    @Inject(RetentionService) private readonly retention: RetentionService,
  ) {}

  /** Плашки о подписках для сайта. В приложении не показываем: здесь есть скидки. */
  @Get('me/subscription-notices')
  notices(@CurrentViewer() viewer: Viewer) {
    return this.retention.notices(viewer);
  }

  /** Скидка ушедшим подписчикам: настройка автора. */
  @Get('creators/me/winback')
  winback(@CurrentViewer() viewer: Viewer) {
    return this.retention.winback(viewer);
  }

  @Put('creators/me/winback')
  setWinback(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(setWinbackSchema)) body: SetWinbackInput,
  ) {
    return this.retention.setWinback(viewer, body);
  }
}
