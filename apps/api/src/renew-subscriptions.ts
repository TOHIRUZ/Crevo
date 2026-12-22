// Разовый запуск продления подписок и сверки выплат: node dist/renew-subscriptions.js (по cron, например раз в час).
// Позже можно перенести в @nestjs/schedule с блокировкой на один экземпляр.
import './env.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { NotificationsService } from './notifications/notifications.service.js';
import { PayoutsService } from './payouts/payouts.service.js';
import { RetentionService } from './retention/retention.service.js';
import { SubscriptionsService } from './subscriptions/subscriptions.service.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
const result = await app.get(SubscriptionsService).renewDue();
console.log(JSON.stringify({ job: 'renew-subscriptions', ...result }));
// Напоминания: конец подписки, неудачная оплата, новые посты для ушедших.
const reminders = await app.get(RetentionService).sendDue();
console.log(JSON.stringify({ job: 'subscription-reminders', ...reminders }));
// Заодно сверяем выплаты авторам, которые остались в обработке у провайдера.
const payouts = await app.get(PayoutsService).reconcile();
console.log(JSON.stringify({ job: 'reconcile-payouts', ...payouts }));
// Страховка: отложенные посты, которые API по какой-то причине не разослал сам.
const notified = await app.get(NotificationsService).sendDue();
console.log(
  JSON.stringify({ job: 'notify-new-posts', posts: notified.length }),
);
await app.close();
