import { Module } from '@nestjs/common';
import { OneOffController } from './one-off.controller.js';
import { PromoController } from './promo.controller.js';
import { PromoService } from './promo.service.js';
import { SubscriptionsController } from './subscriptions.controller.js';
import { SubscriptionsService } from './subscriptions.service.js';

@Module({
  controllers: [SubscriptionsController, PromoController, OneOffController],
  providers: [SubscriptionsService, PromoService],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
