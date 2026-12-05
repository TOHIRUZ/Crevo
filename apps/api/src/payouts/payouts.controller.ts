import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  HttpStatus,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type AddPayoutCardInput,
  type PayoutStatus,
  type RejectPayoutInput,
  type RequestPayoutInput,
  addPayoutCardSchema,
  payoutStatusSchema,
  rejectPayoutSchema,
  requestPayoutSchema,
} from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ApiError, badRequest } from '../common/errors.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { PayoutsService } from './payouts.service.js';

@Controller()
@UseGuards(AuthGuard)
export class PayoutsController {
  constructor(
    @Inject(PayoutsService) private readonly payouts: PayoutsService,
  ) {}

  /** Баланс, доход по месяцам, последние начисления и правила (комиссия, срок, минимум). */
  @Get('creators/me/earnings')
  earnings(@CurrentViewer() viewer: Viewer) {
    return this.payouts.earnings(viewer);
  }

  @Get('creators/me/payout-cards')
  cards(@CurrentViewer() viewer: Viewer) {
    return this.payouts.listCards(viewer);
  }

  @Post('creators/me/payout-cards')
  addCard(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(addPayoutCardSchema)) body: AddPayoutCardInput,
  ) {
    return this.payouts.addCard(viewer, body.number);
  }

  @Delete('creators/me/payout-cards/:id')
  removeCard(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.payouts.removeCard(viewer, id);
  }

  @Get('creators/me/payouts')
  list(@CurrentViewer() viewer: Viewer) {
    return this.payouts.listPayouts(viewer);
  }

  @Post('creators/me/payouts')
  request(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(requestPayoutSchema)) body: RequestPayoutInput,
  ) {
    return this.payouts.requestPayout(
      viewer,
      body.amountTiyin,
      body.payoutCardId,
    );
  }

  @Post('creators/me/payouts/:id/cancel')
  cancel(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.payouts.cancelPayout(viewer, id);
  }

  // ---------- Админ: проверка заявок ----------

  @Get('admin/payouts')
  adminList(@CurrentViewer() viewer: Viewer, @Query('status') status?: string) {
    this.adminOnly(viewer);
    let parsed: PayoutStatus | undefined;
    if (status) {
      const r = payoutStatusSchema.safeParse(status);
      if (!r.success) throw badRequest('validation_error', 'status');
      parsed = r.data;
    }
    return this.payouts.adminList(parsed);
  }

  @Post('admin/payouts/:id/approve')
  approve(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.payouts.approve(viewer, id);
  }

  @Post('admin/payouts/:id/reject')
  reject(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(rejectPayoutSchema)) body: RejectPayoutInput,
  ) {
    return this.payouts.reject(viewer, id, body.reason);
  }

  private adminOnly(viewer: Viewer) {
    if (viewer.role !== 'admin')
      throw new ApiError(HttpStatus.FORBIDDEN, 'admin_only');
  }
}
