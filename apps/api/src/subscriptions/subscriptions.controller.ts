import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  type SubscribeInput,
  changePaymentMethodSchema,
  subscribeSchema,
} from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Controller()
@UseGuards(AuthGuard)
export class SubscriptionsController {
  constructor(
    @Inject(SubscriptionsService) private readonly subs: SubscriptionsService,
  ) {}

  /** Оформить подписку или сменить тариф у того же автора, оплатив привязанной картой. */
  @Post('tiers/:id/subscribe')
  subscribe(
    @CurrentViewer() viewer: Viewer,
    @Param('id') tierId: string,
    @Body(new ZodPipe(subscribeSchema)) body: SubscribeInput,
  ) {
    return this.subs.subscribe(viewer.userId, tierId, body.paymentMethodId, {
      promoCode: body.promoCode,
      winback: body.winback,
    });
  }

  @Get('me/subscriptions')
  mine(@CurrentViewer() viewer: Viewer) {
    return this.subs.listMine(viewer.userId);
  }

  @Get('me/payments')
  payments(@CurrentViewer() viewer: Viewer) {
    return this.subs.listPayments(viewer.userId);
  }

  /** Состояние платежа. Для pending сайт опрашивает этот адрес, пока провайдер не ответит. */
  @Get('payments/:id')
  payment(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.subs.getPayment(viewer.userId, id);
  }

  @Post('subscriptions/:id/cancel')
  cancel(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.subs.cancel(viewer.userId, id);
  }

  @Post('subscriptions/:id/resume')
  resume(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.subs.resume(viewer.userId, id);
  }

  /** Продление не прошло: оплатить сейчас выбранной картой. Только сайт. */
  @Post('subscriptions/:id/retry')
  retry(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(changePaymentMethodSchema)) body: SubscribeInput,
  ) {
    return this.subs.retryPayment(viewer.userId, id, body.paymentMethodId);
  }

  @Post('subscriptions/:id/payment-method')
  changeCard(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(changePaymentMethodSchema)) body: SubscribeInput,
  ) {
    return this.subs.changePaymentMethod(
      viewer.userId,
      id,
      body.paymentMethodId,
    );
  }
}
