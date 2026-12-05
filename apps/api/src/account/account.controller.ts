import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Inject,
  UseGuards,
} from '@nestjs/common';
import { type DeleteAccountInput, deleteAccountSchema } from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { AccountService } from './account.service.js';

@Controller()
export class AccountController {
  constructor(
    @Inject(AccountService) private readonly account: AccountService,
  ) {}

  /** Удалить свой аккаунт. Тело: { password }. Ответ 200 { ok: true }, дальше токен не работает. */
  @Delete('me')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  remove(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(deleteAccountSchema)) body: DeleteAccountInput,
  ) {
    return this.account.deleteAccount(viewer, body.password);
  }
}
