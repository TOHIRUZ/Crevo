// Рассылка автора: одно сообщение всем действующим подписчикам (или с тарифа и выше).
// Каждому приходит в личную переписку, ответ автор получает лично. Может быть платной.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  BroadcastInput,
  BroadcastView,
  SubscriberRow,
} from '@crevo/shared';
import { ApiError, badRequest, notFound } from '../common/errors.js';
import { requireCreator } from '../creators/creators.service.js';
import {
  DAY_MS,
  type Viewer,
  isSubscriptionEntitled,
} from '../domain/access.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { countMedia, MessagesService } from './messages.service.js';

/** ДОГАДКА: не больше стольких рассылок в сутки, чтобы подписчиков не завалило. */
export const BROADCASTS_PER_DAY = 10;
/** Строк в одном INSERT: у PostgreSQL предел 65 535 параметров на запрос. */
const CHUNK = 2000;

@Injectable()
export class BroadcastsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(MessagesService) private readonly messages: MessagesService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  async create(viewer: Viewer, input: BroadcastInput, now = new Date()) {
    const creatorId = requireCreator(viewer);
    const tier = input.minTierId
      ? await this.db.tier.findUnique({ where: { id: input.minTierId } })
      : null;
    if (input.minTierId && tier?.creatorId !== creatorId)
      throw badRequest('invalid_tier');
    const recent = await this.db.messageContent.count({
      where: {
        creatorId,
        isBroadcast: true,
        createdAt: { gt: new Date(+now - DAY_MS) },
      },
    });
    if (recent >= BROADCASTS_PER_DAY)
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'too_many_broadcasts');

    const subs = await this.db.subscription.findMany({
      where: {
        creatorId,
        status: { not: 'expired' },
        subscriber: { deletedAt: null, blockedAt: null },
        ...(tier ? { tier: { level: { gte: tier.level } } } : {}),
      },
      select: { subscriberId: true, status: true, currentPeriodEnd: true },
    });
    const userIds = new Set(
      subs
        .filter((s) => isSubscriptionEntitled({ ...s, tierLevel: 0 }, now))
        .map((s) => s.subscriberId),
    );

    const result = await this.db.$transaction(
      async (tx) => {
        const content = await tx.messageContent.create({
          data: {
            senderId: viewer.userId,
            creatorId,
            text: input.text,
            priceTiyin: input.priceTiyin,
            teaser: input.priceTiyin ? input.teaser : '',
            isBroadcast: true,
            minLevel: tier?.level ?? null,
            createdAt: now,
          },
        });
        await this.media.attachToMessage(
          tx,
          creatorId,
          content.id,
          input.mediaIds,
        );
        const all = [...userIds];
        for (let i = 0; i < all.length; i += CHUNK)
          await tx.conversation.createMany({
            data: all
              .slice(i, i + CHUNK)
              .map((userId) => ({ creatorId, userId })),
            skipDuplicates: true,
          });
        // Заблокированные переписки (любой стороной) рассылка пропускает.
        const conversations = (
          await tx.conversation.findMany({
            where: { creatorId, creatorBlockedAt: null, userBlockedAt: null },
            select: { id: true, userId: true },
          })
        ).filter((c) => userIds.has(c.userId));
        if (!conversations.length) throw badRequest('no_recipients');
        for (let i = 0; i < conversations.length; i += CHUNK) {
          const part = conversations.slice(i, i + CHUNK);
          await tx.directMessage.createMany({
            data: part.map((c) => ({
              conversationId: c.id,
              contentId: content.id,
              fromCreator: true,
              createdAt: now,
            })),
          });
          await tx.conversation.updateMany({
            where: { id: { in: part.map((c) => c.id) } },
            data: { lastMessageAt: now },
          });
        }
        return { id: content.id, sent: conversations.length };
      },
      { timeout: 60_000 },
    );
    this.notifications.messageSoon(result.id);
    return result;
  }

  /** Последние рассылки: сколько получили, прочитали и купили. */
  async list(viewer: Viewer): Promise<{ items: BroadcastView[] }> {
    const creatorId = requireCreator(viewer);
    const rows = await this.db.messageContent.findMany({
      where: { creatorId, isBroadcast: true, deletedAt: null },
      include: { media: { select: { kind: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    if (!rows.length) return { items: [] };
    const stats = await this.db.$queryRaw<
      { id: string; sent: bigint; read: bigint; purchased: bigint }[]
    >`
      SELECT m."contentId" AS "id", COUNT(*) AS "sent",
        COUNT(*) FILTER (WHERE c."userReadAt" >= m."createdAt") AS "read",
        COUNT(m."purchasedAt") AS "purchased"
      FROM "DirectMessage" m JOIN "Conversation" c ON c."id" = m."conversationId"
      WHERE m."contentId" = ANY(${rows.map((r) => r.id)}) AND m."deletedAt" IS NULL
      GROUP BY 1`;
    const by = new Map(stats.map((s) => [s.id, s]));
    return {
      items: rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        text: r.text,
        teaser: r.teaser,
        mediaCount: countMedia(r.media),
        priceTiyin: r.priceTiyin,
        minLevel: r.minLevel,
        sent: Number(by.get(r.id)?.sent ?? 0),
        read: Number(by.get(r.id)?.read ?? 0),
        purchased: Number(by.get(r.id)?.purchased ?? 0),
      })),
    };
  }

  /** Отозвать рассылку: сообщение исчезает у всех, кроме тех, кто его уже купил или покупает. */
  async remove(viewer: Viewer, id: string) {
    const creatorId = requireCreator(viewer);
    const content = await this.db.messageContent.findUnique({ where: { id } });
    if (
      !content ||
      !content.isBroadcast ||
      content.deletedAt ||
      content.creatorId !== creatorId
    )
      throw notFound('Рассылка');
    const left = await this.db.$transaction(
      async (tx) => {
        // Сначала блокируем строки, потом отдельным запросом смотрим на платежи: оплата,
        // начатая до блокировки, уже видна (см. SubscriptionsService.purchaseMessage).
        await tx.$executeRaw`SELECT 1 FROM "DirectMessage" WHERE "contentId" = ${id} ORDER BY "id" FOR UPDATE`;
        await tx.directMessage.updateMany({
          where: {
            contentId: id,
            deletedAt: null,
            purchasedAt: null,
            payments: { none: { status: 'pending' } },
          },
          data: { deletedAt: new Date() },
        });
        return tx.directMessage.count({
          where: { contentId: id, deletedAt: null },
        });
      },
      { timeout: 60_000 },
    );
    if (left === 0) await this.messages.eraseContent(id);
    return { ok: true, kept: left };
  }

  /** Действующие подписчики: кому автор может написать первым. */
  async subscribers(
    viewer: Viewer,
    q?: string,
    now = new Date(),
  ): Promise<{ items: SubscriberRow[] }> {
    const creatorId = requireCreator(viewer);
    const name = q?.trim().slice(0, 100);
    const rows = await this.db.subscription.findMany({
      where: {
        creatorId,
        status: { not: 'expired' },
        // С запасом на льготный период; точную проверку делает isSubscriptionEntitled ниже.
        currentPeriodEnd: { gt: new Date(+now - 7 * DAY_MS) },
        subscriber: {
          deletedAt: null,
          blockedAt: null,
          ...(name
            ? { displayName: { contains: name, mode: 'insensitive' } }
            : {}),
        },
      },
      include: {
        tier: { select: { title: true } },
        subscriber: { select: { displayName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return {
      items: rows
        .filter((s) => isSubscriptionEntitled({ ...s, tierLevel: 0 }, now))
        .map((s) => ({
          userId: s.subscriberId,
          name: s.subscriber.displayName,
          avatarUrl: null,
          tierTitle: s.tier.title,
        })),
    };
  }
}
