import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  type BroadcastInput,
  type MessageSettings,
  type OpenConversationInput,
  type ReadConversationInput,
  type SendMessageInput,
  type UpdateConversationInput,
  broadcastSchema,
  messageSettingsSchema,
  openConversationSchema,
  readConversationSchema,
  sendMessageSchema,
  updateConversationSchema,
} from '@crevo/shared';
import { AuthGuard } from '../auth/auth.guard.js';
import { CurrentViewer } from '../auth/viewer.js';
import { ZodPipe } from '../common/zod.pipe.js';
import type { Viewer } from '../domain/access.js';
import { BroadcastsService } from './broadcasts.service.js';
import { MessagesService } from './messages.service.js';

/** Личные сообщения. Оплата платного сообщения: POST /messages/:id/purchase в OneOffController. */
@Controller()
@UseGuards(AuthGuard)
export class MessagesController {
  constructor(
    @Inject(MessagesService) private readonly messages: MessagesService,
    @Inject(BroadcastsService) private readonly broadcasts: BroadcastsService,
  ) {}

  /** Список переписок: ?as=fan (по умолчанию) с авторами, ?as=creator с подписчиками. */
  @Get('conversations')
  list(
    @CurrentViewer() viewer: Viewer,
    @Query('as') as?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.messages.list(
      viewer,
      as === 'creator' ? 'creator' : 'fan',
      cursor,
    );
  }

  @Get('conversations/unread')
  unread(@CurrentViewer() viewer: Viewer) {
    return this.messages.unread(viewer);
  }

  @Post('conversations')
  @HttpCode(200)
  open(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(openConversationSchema)) body: OpenConversationInput,
  ) {
    return this.messages.open(viewer, body);
  }

  @Get('conversations/:id')
  get(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.messages.get(viewer, id);
  }

  /** Заблокировать собеседника или выключить пуши этой переписки. */
  @Patch('conversations/:id')
  update(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(updateConversationSchema)) body: UpdateConversationInput,
  ) {
    return this.messages.update(viewer, id, body);
  }

  @Get('conversations/:id/messages')
  page(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Query('before') before?: string,
    @Query('after') after?: string,
  ) {
    return this.messages.messages(viewer, id, { before, after });
  }

  @Post('conversations/:id/messages')
  send(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(sendMessageSchema)) body: SendMessageInput,
  ) {
    return this.messages.send(viewer, id, body);
  }

  @Delete('conversations/:id/messages/:messageId')
  remove(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
  ) {
    return this.messages.remove(viewer, id, messageId);
  }

  @Post('conversations/:id/read')
  @HttpCode(200)
  read(
    @CurrentViewer() viewer: Viewer,
    @Param('id') id: string,
    @Body(new ZodPipe(readConversationSchema)) body: ReadConversationInput,
  ) {
    return this.messages.read(viewer, id, body.messageId);
  }

  /** Платное сообщение для страницы оплаты на сайте. */
  @Get('messages/:id/offer')
  offer(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.messages.offer(viewer, id);
  }

  // ---------- Кабинет автора ----------

  @Get('creators/me/message-settings')
  settings(@CurrentViewer() viewer: Viewer) {
    return this.messages.settings(viewer);
  }

  @Patch('creators/me/message-settings')
  updateSettings(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(messageSettingsSchema)) body: MessageSettings,
  ) {
    return this.messages.updateSettings(viewer, body);
  }

  @Get('creators/me/subscribers')
  subscribers(@CurrentViewer() viewer: Viewer, @Query('q') q?: string) {
    return this.broadcasts.subscribers(viewer, q);
  }

  @Get('creators/me/broadcasts')
  broadcastList(@CurrentViewer() viewer: Viewer) {
    return this.broadcasts.list(viewer);
  }

  @Post('creators/me/broadcasts')
  broadcast(
    @CurrentViewer() viewer: Viewer,
    @Body(new ZodPipe(broadcastSchema)) body: BroadcastInput,
  ) {
    return this.broadcasts.create(viewer, body);
  }

  @Delete('creators/me/broadcasts/:id')
  removeBroadcast(@CurrentViewer() viewer: Viewer, @Param('id') id: string) {
    return this.broadcasts.remove(viewer, id);
  }
}
