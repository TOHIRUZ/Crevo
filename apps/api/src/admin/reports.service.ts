// Жалобы пользователей на пост, комментарий или автора.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { CreateReportInput } from '@crevo/shared';
import { ApiError, notFound } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Не больше стольких жалоб в сутки от одного человека (защита от засорения очереди). */
export const REPORTS_PER_DAY = 20;

@Injectable()
export class ReportsService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async create(viewer: Viewer, input: CreateReportInput, now = new Date()) {
    const recent = await this.db.report.count({
      where: {
        reporterId: viewer.userId,
        createdAt: { gte: new Date(now.getTime() - 86_400_000) },
      },
    });
    if (recent >= REPORTS_PER_DAY)
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'too_many_attempts');

    let snapshot = '';
    if (input.messageId) {
      // Переписка личная: пожаловаться может только тот, кому сообщение пришло.
      const m = await this.db.directMessage.findUnique({
        where: { id: input.messageId },
        include: { content: true, conversation: true },
      });
      const recipient =
        m &&
        (m.fromCreator
          ? m.conversation.userId === viewer.userId
          : m.conversation.creatorId === viewer.creatorProfileId);
      if (!m || m.deletedAt || !recipient) throw notFound('Сообщение');
      snapshot = (m.content.text || m.content.teaser).slice(0, 1000);
    } else if (input.commentId) {
      const c = await this.db.comment.findUnique({ where: { id: input.commentId } });
      if (!c) throw notFound('Комментарий');
      snapshot = c.body.slice(0, 1000);
    } else if (input.postId) {
      const p = await this.db.post.findUnique({ where: { id: input.postId } });
      if (!p || p.draft) throw notFound('Пост');
      snapshot = p.title;
    } else if (input.creatorId) {
      const c = await this.db.creatorProfile.findUnique({ where: { id: input.creatorId } });
      if (!c || c.deletedAt) throw notFound('Автор');
      snapshot = `@${c.handle} · ${c.displayName}`;
    }
    const target = {
      postId: input.postId ?? null,
      commentId: input.commentId ?? null,
      creatorId: input.creatorId ?? null,
      messageId: input.messageId ?? null,
    };
    // Повторная жалоба на то же самое, пока первая не разобрана, новую не создаёт.
    const open = await this.db.report.findFirst({
      where: { reporterId: viewer.userId, status: 'open', ...target },
    });
    if (open) return { id: open.id, duplicate: true };
    const report = await this.db.report.create({
      data: {
        reporterId: viewer.userId,
        ...target,
        reason: input.reason,
        details: input.details ?? '',
        snapshot,
      },
    });
    return { id: report.id, duplicate: false };
  }
}
