import { Module } from '@nestjs/common';
import {
  AdminMailController,
  ResendWebhookController,
} from './mail.controller.js';
import { MailService } from './mail.service.js';
import { MAIL_PROVIDER, ResendProvider } from './resend.js';

/** Почта поддержки в админке. Без RESEND_API_KEY приём и отправка выключены. */
@Module({
  controllers: [AdminMailController, ResendWebhookController],
  providers: [
    MailService,
    {
      provide: MAIL_PROVIDER,
      useFactory: () => {
        const key = process.env.RESEND_API_KEY?.trim();
        return key
          ? new ResendProvider(key, process.env.RESEND_BASE_URL)
          : null;
      },
    },
  ],
})
export class MailModule {}
