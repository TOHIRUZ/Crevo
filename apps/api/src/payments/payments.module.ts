import { Global, Module } from '@nestjs/common';
import { FakePaymentGateway, PAYMENT_GATEWAY } from './payment-gateway.js';

/**
 * ВРЕМЕННО: подключён тестовый шлюз. Когда будут договоры с Payme/Click,
 * здесь появится выбор реального шлюза по конфигурации.
 */
@Global()
@Module({
  providers: [{ provide: PAYMENT_GATEWAY, useClass: FakePaymentGateway }],
  exports: [PAYMENT_GATEWAY],
})
export class PaymentsModule {}
