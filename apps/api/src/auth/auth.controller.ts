import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  type LoginInput,
  type RegisterInput,
  type TvApproveInput,
  type TvPollInput,
  loginSchema,
  registerSchema,
  tvApproveSchema,
  tvPollSchema,
} from '@crevo/shared';
import { ActivityService } from '../activity/activity.service.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { TvLoginService } from './tv-login.service.js';
import { CurrentViewer } from './viewer.js';

@Controller()
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(TvLoginService) private readonly tv: TvLoginService,
    @Inject(ActivityService) private readonly activity: ActivityService,
  ) {}

  @Post('auth/register')
  register(
    @Body(new ZodPipe(registerSchema)) body: RegisterInput,
    @Req() req: Request,
  ) {
    return this.auth.register(body, this.activity.signupInfo(req));
  }

  @Post('auth/login')
  @HttpCode(200)
  login(@Body(new ZodPipe(loginSchema)) body: LoginInput) {
    return this.auth.login(body);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentViewer() viewer: Viewer) {
    return this.auth.me(viewer.userId);
  }

  /** ТВ: получить код для входа. */
  @Post('auth/tv/start')
  @HttpCode(200)
  tvStart() {
    return this.tv.start();
  }

  /** ТВ: опрос, подтвердил ли зритель код на сайте. */
  @Post('auth/tv/poll')
  @HttpCode(200)
  tvPoll(@Body(new ZodPipe(tvPollSchema)) body: TvPollInput) {
    return this.tv.poll(body.deviceCode);
  }

  /** Сайт: вошедший зритель подтверждает код с экрана ТВ. */
  @Post('auth/tv/approve')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  tvApprove(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(tvApproveSchema)) body: TvApproveInput,
  ) {
    return this.tv.approve(viewer.userId, body.code);
  }
}
