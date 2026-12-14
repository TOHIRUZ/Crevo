import {
  type ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import type { RequestWithViewer } from '../auth/viewer.js';
import { ApiError } from '../common/errors.js';

/** Вход обязателен и роль admin. Роль читается из БД на каждый запрос (AuthGuard). */
@Injectable()
export class AdminGuard extends AuthGuard {
  override async canActivate(ctx: ExecutionContext): Promise<boolean> {
    await super.canActivate(ctx);
    const req = ctx.switchToHttp().getRequest<RequestWithViewer>();
    if (req.viewer?.role !== 'admin')
      throw new ApiError(HttpStatus.FORBIDDEN, 'admin_only');
    return true;
  }
}
