import './env.js';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    // Сырое тело нужно для проверки подписи вебхуков (Mux, платёжные системы).
    rawBody: true,
  });
  app.enableCors();
  await app.listen(process.env.PORT ?? 4000);
}
await bootstrap();
