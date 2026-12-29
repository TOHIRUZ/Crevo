import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  type RawBodyRequest,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  type MailComposeInput,
  type MailReplyInput,
  type MailUpdateInput,
  mailComposeSchema,
  mailReplySchema,
  mailUpdateSchema,
} from '@crevo/shared';
import { AdminGuard } from '../admin/admin.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { MailService, type ResendEvent } from './mail.service.js';

/** Почта поддержки: только роль admin. */
@Controller('admin/mail')
@UseGuards(AdminGuard)
export class AdminMailController {
  constructor(@Inject(MailService) private readonly mail: MailService) {}

  @Get('state')
  state() {
    return this.mail.state();
  }

  /** Забрать письма, которые не дошли вебхуком. */
  @Post('sync')
  @HttpCode(200)
  sync() {
    return this.mail.sync();
  }

  @Get('threads')
  threads(@Query() q: Record<string, string | undefined>) {
    return this.mail.threads(q);
  }

  /** Новое письмо на любой адрес. */
  @Post('threads')
  compose(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(mailComposeSchema)) body: MailComposeInput,
  ) {
    return this.mail.compose(viewer, body);
  }

  @Get('threads/:id')
  thread(@Param('id') id: string) {
    return this.mail.thread(id);
  }

  @Patch('threads/:id')
  update(
    @Param('id') id: string,
    @Body(new ZodPipe(mailUpdateSchema)) body: MailUpdateInput,
  ) {
    return this.mail.update(id, body);
  }

  @Delete('threads/:id')
  remove(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.mail.remove(viewer, id);
  }

  @Post('threads/:id/reply')
  reply(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(mailReplySchema)) body: MailReplyInput,
  ) {
    return this.mail.reply(viewer, id, body.text);
  }

  /** Повторить неудачную отправку. */
  @Post('messages/:id/retry')
  @HttpCode(200)
  retry(@Param('id') id: string) {
    return this.mail.retry(id);
  }

  @Get('attachments/:id')
  attachment(@Param('id') id: string) {
    return this.mail.attachmentUrl(id);
  }
}

/** Вебхук Resend: пришло письмо, изменился статус отправленного. */
@Controller('webhooks')
export class ResendWebhookController {
  constructor(@Inject(MailService) private readonly mail: MailService) {}

  @Post('resend')
  @HttpCode(200)
  async resend(
    @Req() req: RawBodyRequest<Request>,
    @Headers('svix-id') id: string | undefined,
    @Headers('svix-timestamp') timestamp: string | undefined,
    @Headers('svix-signature') signature: string | undefined,
  ) {
    await this.mail.checkWebhook(req.rawBody, { id, timestamp, signature });
    await this.mail.handleEvent(req.body as ResendEvent);
    return { ok: true };
  }
}
