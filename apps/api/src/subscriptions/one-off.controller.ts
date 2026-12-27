import {
  Body,
  Controller,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  type DonateInput,
  type PurchaseCourseInput,
  type PurchaseMessageInput,
  type PurchasePostInput,
  donateSchema,
  purchaseCourseSchema,
  purchaseMessageSchema,
  purchasePostSchema,
} from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { SubscriptionsService } from './subscriptions.service.js';

/**
 * Разовые платежи на сайте: донат автору, покупка отдельного поста, онлайн-курса и платного сообщения.
 * Ответ как у оформления подписки: { payment, subscription: null }; pending клиент опрашивает GET /payments/:id.
 * В приложении этих кнопок нет: Apple и Google требуют свой биллинг для цифровых покупок.
 */
@Controller()
@UseGuards(AuthGuard)
export class OneOffController {
  constructor(
    @Inject(SubscriptionsService) private readonly subs: SubscriptionsService,
  ) {}

  @Post('creators/:id/donate')
  donate(
    @CurrentViewer() viewer: Viewer,
    @Param('id') creatorId: string,
    @Body(new ZodPipe(donateSchema)) body: DonateInput,
  ) {
    return this.subs.donate(viewer.userId, creatorId, body);
  }

  @Post('posts/:id/purchase')
  purchase(
    @CurrentViewer() viewer: Viewer,
    @Param('id') postId: string,
    @Body(new ZodPipe(purchasePostSchema)) body: PurchasePostInput,
  ) {
    return this.subs.purchasePost(viewer, postId, body.paymentMethodId);
  }

  @Post('courses/:id/purchase')
  purchaseCourse(
    @CurrentViewer() viewer: Viewer,
    @Param('id') courseId: string,
    @Body(new ZodPipe(purchaseCourseSchema)) body: PurchaseCourseInput,
  ) {
    return this.subs.purchaseCourse(viewer, courseId, body.paymentMethodId);
  }

  @Post('messages/:id/purchase')
  purchaseMessage(
    @CurrentViewer() viewer: Viewer,
    @Param('id') messageId: string,
    @Body(new ZodPipe(purchaseMessageSchema)) body: PurchaseMessageInput,
  ) {
    return this.subs.purchaseMessage(viewer, messageId, body.paymentMethodId);
  }
}
