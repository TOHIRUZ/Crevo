import { Global, Module } from '@nestjs/common';
import { EARNINGS_CONFIG, earningsConfigFromEnv } from '../domain/earnings.js';
import { payoutProviderFromEnv } from './fake.provider.js';
import { PayoutsController } from './payouts.controller.js';
import { PayoutsService } from './payouts.service.js';
import { PAYOUT_PROVIDER } from './provider.js';

/** Доходы авторов и выплаты. Global: подписки начисляют доход через PayoutsService. */
@Global()
@Module({
  controllers: [PayoutsController],
  providers: [
    { provide: EARNINGS_CONFIG, useFactory: () => earningsConfigFromEnv() },
    { provide: PAYOUT_PROVIDER, useFactory: () => payoutProviderFromEnv() },
    PayoutsService,
  ],
  exports: [PayoutsService],
})
export class PayoutsModule {}
