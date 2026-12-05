import { Global, Module } from '@nestjs/common';
import { PAYMENT_GATEWAYS } from './gateway.js';
import { gatewaysFromEnv } from './gateways.js';
import { PaymentGateways } from './payment-gateways.service.js';
import { PaymentMethodsController } from './payment-methods.controller.js';
import { PaymentMethodsService } from './payment-methods.service.js';

/** Шлюзы Payme и Click (или тестовые, пока нет ключей) и привязка карт. */
@Global()
@Module({
  controllers: [PaymentMethodsController],
  providers: [
    { provide: PAYMENT_GATEWAYS, useFactory: () => gatewaysFromEnv() },
    PaymentGateways,
    PaymentMethodsService,
  ],
  exports: [PaymentGateways, PaymentMethodsService],
})
export class PaymentsModule {}
