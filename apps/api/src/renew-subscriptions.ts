// Разовый запуск продления подписок и сверки выплат: node dist/renew-subscriptions.js (по cron, например раз в час).
// Позже можно перенести в @nestjs/schedule с блокировкой на один экземпляр.
import './env.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { PayoutsService } from './payouts/payouts.service.js';
import { SubscriptionsService } from './subscriptions/subscriptions.service.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
const result = await app.get(SubscriptionsService).renewDue();
console.log(JSON.stringify({ job: 'renew-subscriptions', ...result }));
// Заодно сверяем выплаты авторам, которые остались в обработке у провайдера.
const payouts = await app.get(PayoutsService).reconcile();
console.log(JSON.stringify({ job: 'reconcile-payouts', ...payouts }));
await app.close();
