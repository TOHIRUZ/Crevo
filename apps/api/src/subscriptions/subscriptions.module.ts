import { Module } from '@nestjs/common';
import { PromoController } from './promo.controller.js';
import { PromoService } from './promo.service.js';
import { SubscriptionsController } from './subscriptions.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Module({
  controllers: [SubscriptionsController, PromoController],
  providers: [SubscriptionsService, PromoService],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
