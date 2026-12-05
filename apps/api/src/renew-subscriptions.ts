// Разовый запуск продления подписок: node dist/renew-subscriptions.js (по cron, например раз в час).
// Позже можно перенести в @nestjs/schedule с блокировкой на один экземпляр.
import './env.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { SubscriptionsService } from './subscriptions/subscriptions.service.js';

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
const result = await app.get(SubscriptionsService).renewDue();
console.log(JSON.stringify({ job: 'renew-subscriptions', ...result }));
await app.close();
