// Личные сообщения автора и подписчика. Кто может писать:
// - подписчик: пока действует подписка и автор принимает сообщения;
// - автор: любому действующему подписчику и в уже начатую переписку.
// Когда подписка закончилась, история и купленные сообщения остаются открытыми.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  ConversationPage,
  ConversationSide,
  ConversationView,
  DirectMessageView,
  MessageOffer,
  MessagesPage,
  MessageSettings,
  OpenConversationInput,
  SendMessageInput,
  UnreadConversations,
  UpdateConversationInput,
  WriteBlock,
} from '@crevo/shared';
import {
  ApiError,
  badRequest,
  conflict,
  forbidden,
  notFound,
} from '../common/errors.js';
import { requireCreator } from '../creators/creators.service.js';
import { type Viewer, isSubscriptionEntitled } from '../domain/access.js';
import { Prisma, type Media } from '../generated/prisma/client.js';
import { MediaService } from '../media/media.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const PAGE = 30;
/** ДОГАДКА: не больше стольких сообщений в минуту от одной стороны переписки. */
export const MESSAGES_PER_MINUTE = 20;
/** Клиент спрашивает новые раз в несколько секунд: с запасом берём чуть раньше последнего. */
const OVERLAP_MS = 10_000;
/** Сколько времени отдаём id удалённых сообщений открытым клиентам. */
const DELETED_WINDOW_MS = 10 * 60_000;

const withPeers = {
  creator: { include: { user: { select: { blockedAt: true } } } },
  user: { select: { displayName: true, blockedAt: true, deletedAt: true } },
} satisfies Prisma.ConversationInclude;
type Conv = Prisma.ConversationGetPayload<{ include: typeof withPeers }>;

const withContent = {
  content: { include: { media: { orderBy: { position: 'asc' } } } },
} satisfies Prisma.DirectMessageInclude;
type Msg = Prisma.DirectMessageGetPayload<{ include: typeof withContent }>;

export const countMedia = (media: Pick<Media, 'kind'>[]) => {
  const n = { image: 0, video: 0, audio: 0, file: 0 };
  for (const m of media) n[m.kind]++;
  return n;
};

/** Подписчик пишет только текст: файлы и цена бывают у автора. */
function checkContent(side: ConversationSide, input: SendMessageInput) {
  if (side === 'fan' && (input.priceTiyin || input.mediaIds.length))
    throw forbidden('creator_required');
}

@Injectable()
export class MessagesService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- Переписки ----------

  async list(
    viewer: Viewer,
    side: ConversationSide,
    cursor?: string,
    now = new Date(),
  ): Promise<ConversationPage> {
    const by = side === 'creator' ? 'lastPersonalAt' : 'lastMessageAt';
    const [at, id] = (cursor ?? '').split('_');
    const before = new Date(Number(at));
    const rows = await this.db.conversation.findMany({
      where: {
        ...(side === 'creator'
          ? { creatorId: requireCreator(viewer) }
          : { userId: viewer.userId }),
        [by]: { not: null },
        ...(cursor && id && !Number.isNaN(before.getTime())
          ? { OR: [{ [by]: { lt: before } }, { [by]: before, id: { lt: id } }] }
          : {}),
      },
      include: withPeers,
      orderBy: [{ [by]: 'desc' }, { id: 'desc' }],
      take: PAGE + 1,
    });
    const page = rows.slice(0, PAGE);
    const tail = page.at(-1);
    return {
      items: await this.views(page, side, now),
      nextCursor:
        rows.length > PAGE && tail ? `${tail[by]!.getTime()}_${tail.id}` : null,
    };
  }

  /** Число переписок с непрочитанным, отдельно как подписчик и как автор. */
  async unread(viewer: Viewer): Promise<UnreadConversations> {
    const [row] = await this.db.$queryRaw<{ fan: bigint; creator: bigint }[]>`
      SELECT
        (SELECT COUNT(*) FROM "Conversation" c WHERE c."userId" = ${viewer.userId}
          AND EXISTS (SELECT 1 FROM "DirectMessage" m
            WHERE m."conversationId" = c."id" AND m."fromCreator" AND m."deletedAt" IS NULL
              AND (c."userReadAt" IS NULL OR m."createdAt" > c."userReadAt"))) AS "fan",
        (SELECT COUNT(*) FROM "Conversation" c WHERE c."creatorId" = ${viewer.creatorProfileId ?? ''}
          AND EXISTS (SELECT 1 FROM "DirectMessage" m
            WHERE m."conversationId" = c."id" AND NOT m."fromCreator" AND m."deletedAt" IS NULL
              AND (c."creatorReadAt" IS NULL OR m."createdAt" > c."creatorReadAt"))) AS "creator"`;
    return { fan: Number(row.fan), creator: Number(row.creator) };
  }

  /** Открыть переписку: вернуть существующую или создать. Пустая в списках не видна. */
  async open(viewer: Viewer, input: OpenConversationInput, now = new Date()) {
    const pair = input.creatorId
      ? { creatorId: input.creatorId, userId: viewer.userId }
      : { creatorId: requireCreator(viewer), userId: input.userId! };
    const existing = await this.db.conversation.findUnique({
      where: { creatorId_userId: pair },
      select: { id: true },
    });
    if (existing) return this.get(viewer, existing.id, now);

    const creator = await this.db.creatorProfile.findUnique({
      where: { id: pair.creatorId },
      include: { user: { select: { blockedAt: true } } },
    });
    if (!creator || creator.deletedAt || creator.user.blockedAt)
      throw notFound('Автор');
    if (creator.userId === pair.userId) throw badRequest('cannot_message_self');
    if (!(await this.entitledTier(pair.creatorId, pair.userId, now))) {
      // Автору не подтверждаем, что такой пользователь вообще есть.
      if (input.userId) throw notFound('Подписчик');
      throw forbidden('subscription_required');
    }
    if (input.creatorId && !creator.acceptMessages)
      throw forbidden('messages_closed');
    const created = await this.db.conversation.upsert({
      where: { creatorId_userId: pair },
      create: pair,
      update: {},
      select: { id: true },
    });
    return this.get(viewer, created.id, now);
  }

  async get(viewer: Viewer, id: string, now = new Date()) {
    const { conv, side } = await this.own(viewer, id);
    return (await this.views([conv], side, now))[0];
  }

  async update(viewer: Viewer, id: string, input: UpdateConversationInput) {
    const { side } = await this.own(viewer, id);
    const now = new Date();
    const blockedAt =
      input.blocked === undefined ? undefined : input.blocked ? now : null;
    await this.db.conversation.update({
      where: { id },
      data:
        side === 'creator'
          ? { creatorBlockedAt: blockedAt, creatorMuted: input.muted }
          : { userBlockedAt: blockedAt, userMuted: input.muted },
    });
    return this.get(viewer, id, now);
  }

  /** Прочитано до этого сообщения. Назад отметка не двигается. */
  async read(viewer: Viewer, id: string, messageId: string) {
    const { side } = await this.own(viewer, id);
    const m = await this.db.directMessage.findUnique({
      where: { id: messageId },
      select: { conversationId: true, createdAt: true },
    });
    if (!m || m.conversationId !== id) throw notFound('Сообщение');
    const field = side === 'creator' ? 'creatorReadAt' : 'userReadAt';
    await this.db.conversation.updateMany({
      where: {
        id,
        OR: [{ [field]: null }, { [field]: { lt: m.createdAt } }],
      },
      data: { [field]: m.createdAt },
    });
    return { ok: true };
  }

  // ---------- Сообщения ----------

  /**
   * Без параметров: последние. before: старше этого сообщения. after: новее (с небольшим
   * запасом, клиент убирает повторы по id).
   */
  async messages(
    viewer: Viewer,
    id: string,
    q: { before?: string; after?: string },
    now = new Date(),
  ): Promise<MessagesPage> {
    const { conv, side } = await this.own(viewer, id);
    const anchorId = q.after ?? q.before;
    const anchor = anchorId
      ? await this.db.directMessage.findUnique({
          where: { id: anchorId },
          select: { id: true, conversationId: true, createdAt: true },
        })
      : null;
    if (anchorId && anchor?.conversationId !== id) throw notFound('Сообщение');

    const range: Prisma.DirectMessageWhereInput = !anchor
      ? {}
      : q.after
        ? { createdAt: { gte: new Date(+anchor.createdAt - OVERLAP_MS) } }
        : {
            OR: [
              { createdAt: { lt: anchor.createdAt } },
              { createdAt: anchor.createdAt, id: { lt: anchor.id } },
            ],
          };
    const order = q.after ? 'asc' : 'desc';
    // Запас в OVERLAP_MS ограничен лимитом сообщений в минуту: 100 строк хватает, чтобы продвинуться.
    const take = q.after ? 100 : PAGE;
    const [rows, deleted] = await Promise.all([
      this.db.directMessage.findMany({
        where: { conversationId: id, deletedAt: null, ...range },
        include: withContent,
        orderBy: [{ createdAt: order }, { id: order }],
        take: take + 1,
      }),
      this.db.directMessage.findMany({
        where: {
          conversationId: id,
          deletedAt: { gte: new Date(+now - DELETED_WINDOW_MS) },
        },
        select: { id: true },
      }),
    ]);
    const page = rows.slice(0, take);
    if (!q.after) page.reverse();
    return {
      messages: await Promise.all(page.map((m) => this.messageView(m, side))),
      hasMore: rows.length > take,
      deletedIds: deleted.map((d) => d.id),
      peerReadAt: this.peerReadAt(conv, side),
      writeBlock: await this.writeBlock(conv, side, now),
    };
  }

  async send(
    viewer: Viewer,
    id: string,
    input: SendMessageInput,
    now = new Date(),
  ): Promise<DirectMessageView> {
    const { conv, side } = await this.own(viewer, id);
    checkContent(side, input);
    const block = await this.writeBlock(conv, side, now);
    if (block) throw forbidden(block);
    const fromCreator = side === 'creator';
    const recent = await this.db.directMessage.count({
      where: {
        conversationId: id,
        fromCreator,
        createdAt: { gt: new Date(+now - 60_000) },
      },
    });
    if (recent >= MESSAGES_PER_MINUTE)
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'messages_too_fast');

    const message = await this.db.$transaction(async (tx) => {
      const content = await tx.messageContent.create({
        data: {
          senderId: viewer.userId,
          creatorId: fromCreator ? conv.creatorId : null,
          text: input.text,
          priceTiyin: input.priceTiyin,
          teaser: input.priceTiyin ? input.teaser : '',
          createdAt: now,
        },
      });
      await this.media.attachToMessage(
        tx,
        conv.creatorId,
        content.id,
        input.mediaIds,
      );
      const m = await tx.directMessage.create({
        data: {
          conversationId: id,
          contentId: content.id,
          fromCreator,
          createdAt: now,
        },
        include: withContent,
      });
      await tx.conversation.update({
        where: { id },
        data: { lastMessageAt: now, lastPersonalAt: now },
      });
      return m;
    });
    this.notifications.messageSoon(message.contentId);
    return this.messageView(message, side);
  }

  /**
   * Удалить своё сообщение у обоих. Оплаченное удалить нельзя: подписчик купил его навсегда.
   */
  async remove(viewer: Viewer, id: string, messageId: string) {
    const { side } = await this.own(viewer, id);
    const m = await this.db.directMessage.findUnique({
      where: { id: messageId },
      include: { content: { select: { isBroadcast: true } } },
    });
    if (
      !m ||
      m.conversationId !== id ||
      m.deletedAt ||
      m.fromCreator !== (side === 'creator')
    )
      throw notFound('Сообщение');
    await this.db.$transaction(async (tx) => {
      // Та же блокировка, что при оплате: см. SubscriptionsService.purchaseMessage.
      const [row] = await tx.$queryRaw<
        { purchasedAt: Date | null }[]
      >`SELECT "purchasedAt" FROM "DirectMessage" WHERE "id" = ${messageId} FOR UPDATE`;
      if (!row) throw notFound('Сообщение');
      if (row.purchasedAt) throw conflict('message_purchased');
      const paying = await tx.payment.count({
        where: { messageId, status: 'pending' },
      });
      if (paying) throw conflict('payment_in_progress');
      await tx.directMessage.update({
        where: { id: messageId },
        data: { deletedAt: new Date() },
      });
    });
    // Содержимое рассылки ещё нужно остальным получателям.
    if (!m.content.isBroadcast) await this.eraseContent(m.contentId);
    return { ok: true };
  }

  /** По жалобе: убрать у всех получателей, даже если сообщение оплачено. */
  async removeByAdmin(messageId: string) {
    const m = await this.db.directMessage.findUnique({
      where: { id: messageId },
      select: { contentId: true },
    });
    if (!m) throw notFound('Сообщение');
    await this.db.directMessage.updateMany({
      where: { contentId: m.contentId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    await this.eraseContent(m.contentId);
  }

  /** Стереть текст и файлы удалённого сообщения. Подпись остаётся в истории доходов. */
  async eraseContent(contentId: string) {
    const files = await this.db.media.findMany({
      where: { messageContentId: contentId },
    });
    await this.db.$transaction([
      this.db.media.deleteMany({ where: { messageContentId: contentId } }),
      this.db.messageContent.update({
        where: { id: contentId },
        data: { text: '', deletedAt: new Date() },
      }),
    ]);
    await this.media.purge(files);
  }

  /** Что покупает подписчик: для страницы оплаты на сайте. */
  async offer(viewer: Viewer, messageId: string): Promise<MessageOffer> {
    const m = await this.db.directMessage.findUnique({
      where: { id: messageId },
      include: { ...withContent, conversation: { include: withPeers } },
    });
    if (
      !m ||
      m.deletedAt ||
      m.conversation.userId !== viewer.userId ||
      !m.content.priceTiyin ||
      m.conversation.creator.deletedAt ||
      m.conversation.creator.user.blockedAt
    )
      throw notFound('Сообщение');
    const { handle, displayName, avatarUrl } = m.conversation.creator;
    return {
      id: m.id,
      conversationId: m.conversationId,
      teaser: m.content.teaser,
      mediaCount: countMedia(m.content.media),
      priceTiyin: m.content.priceTiyin,
      purchased: Boolean(m.purchasedAt),
      creator: { handle, displayName, avatarUrl },
    };
  }

  // ---------- Настройки автора ----------

  async settings(viewer: Viewer): Promise<MessageSettings> {
    return this.db.creatorProfile.findUniqueOrThrow({
      where: { id: requireCreator(viewer) },
      select: { acceptMessages: true },
    });
  }

  async updateSettings(
    viewer: Viewer,
    input: MessageSettings,
  ): Promise<MessageSettings> {
    return this.db.creatorProfile.update({
      where: { id: requireCreator(viewer) },
      data: { acceptMessages: input.acceptMessages },
      select: { acceptMessages: true },
    });
  }

  // ---------- Внутреннее ----------

  /** Переписка и сторона зрителя. Чужая переписка для всех, даже админа, как несуществующая. */
  private async own(viewer: Viewer, id: string) {
    const conv = await this.db.conversation.findUnique({
      where: { id },
      include: withPeers,
    });
    const side: ConversationSide | null =
      conv?.userId === viewer.userId
        ? 'fan'
        : conv && conv.creatorId === viewer.creatorProfileId
          ? 'creator'
          : null;
    if (!conv || !side) throw notFound('Переписка');
    return { conv, side };
  }

  private async entitledTier(creatorId: string, userId: string, now: Date) {
    const sub = await this.db.subscription.findUnique({
      where: { subscriberId_creatorId: { subscriberId: userId, creatorId } },
      include: { tier: { select: { title: true, level: true } } },
    });
    return sub && isSubscriptionEntitled({ ...sub, tierLevel: 0 }, now)
      ? sub.tier
      : null;
  }

  private async writeBlock(conv: Conv, side: ConversationSide, now: Date) {
    const entitled =
      side === 'creator' ||
      Boolean(await this.entitledTier(conv.creatorId, conv.userId, now));
    return this.blockReason(conv, side, entitled);
  }

  private blockReason(
    conv: Conv,
    side: ConversationSide,
    entitled: boolean,
  ): WriteBlock | null {
    const isCreator = side === 'creator';
    const { creator, user } = conv;
    if (
      isCreator
        ? user.deletedAt || user.blockedAt
        : creator.deletedAt || creator.user.blockedAt
    )
      return 'unavailable';
    if (isCreator ? conv.creatorBlockedAt : conv.userBlockedAt)
      return 'blocked_by_me';
    if (isCreator ? conv.userBlockedAt : conv.creatorBlockedAt)
      return 'blocked';
    if (isCreator) return null;
    if (!entitled) return 'subscription_required';
    return creator.acceptMessages ? null : 'messages_closed';
  }

  private peerReadAt(conv: Conv, side: ConversationSide) {
    const at = side === 'creator' ? conv.userReadAt : conv.creatorReadAt;
    return at?.toISOString() ?? null;
  }

  private async views(
    rows: Conv[],
    side: ConversationSide,
    now: Date,
  ): Promise<ConversationView[]> {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const isCreator = side === 'creator';
    const [lasts, unread, subs] = await Promise.all([
      this.db.$queryRaw<{ id: string }[]>`
        SELECT DISTINCT ON ("conversationId") "id" FROM "DirectMessage"
        WHERE "conversationId" IN (${Prisma.join(ids)}) AND "deletedAt" IS NULL
        ORDER BY "conversationId", "createdAt" DESC, "id" DESC`.then((last) =>
        this.db.directMessage.findMany({
          where: { id: { in: last.map((m) => m.id) } },
          include: withContent,
        }),
      ),
      this.db.$queryRaw<{ id: string; n: bigint }[]>`
        SELECT c."id", COUNT(*) AS "n"
        FROM "Conversation" c JOIN "DirectMessage" m ON m."conversationId" = c."id"
        WHERE c."id" IN (${Prisma.join(ids)}) AND m."deletedAt" IS NULL
          AND m."fromCreator" = ${!isCreator}
          AND m."createdAt" > COALESCE(
            CASE WHEN ${isCreator} THEN c."creatorReadAt" ELSE c."userReadAt" END,
            '-infinity'::timestamp)
        GROUP BY 1`,
      this.db.subscription.findMany({
        where: {
          OR: rows.map((r) => ({
            creatorId: r.creatorId,
            subscriberId: r.userId,
          })),
        },
        include: { tier: { select: { title: true } } },
      }),
    ]);
    const lastBy = new Map(lasts.map((m) => [m.conversationId, m]));
    const unreadBy = new Map(unread.map((u) => [u.id, Number(u.n)]));
    const subBy = new Map(
      subs
        .filter((s) => isSubscriptionEntitled({ ...s, tierLevel: 0 }, now))
        .map((s) => [`${s.creatorId}:${s.subscriberId}`, s.tier.title]),
    );
    return rows.map((conv) => {
      const last = lastBy.get(conv.id);
      const tierTitle = subBy.get(`${conv.creatorId}:${conv.userId}`) ?? null;
      const locked = Boolean(last && this.isLocked(last, side));
      return {
        id: conv.id,
        side,
        peer: isCreator
          ? {
              name: conv.user.displayName,
              avatarUrl: null,
              handle: null,
              tierTitle,
            }
          : {
              name: conv.creator.displayName,
              avatarUrl: conv.creator.avatarUrl,
              handle: conv.creator.deletedAt ? null : conv.creator.handle,
              tierTitle: null,
            },
        writeBlock: this.blockReason(conv, side, tierTitle !== null),
        blockedByMe: Boolean(
          isCreator ? conv.creatorBlockedAt : conv.userBlockedAt,
        ),
        muted: isCreator ? conv.creatorMuted : conv.userMuted,
        peerReadAt: this.peerReadAt(conv, side),
        unread: unreadBy.get(conv.id) ?? 0,
        last: last
          ? {
              mine: last.fromCreator === isCreator,
              text: (locked ? last.content.teaser : last.content.text).slice(
                0,
                200,
              ),
              locked,
              mediaCount: countMedia(last.content.media),
              createdAt: last.createdAt.toISOString(),
            }
          : null,
      };
    });
  }

  private isLocked(m: Msg, side: ConversationSide) {
    return side === 'fan' && Boolean(m.content.priceTiyin) && !m.purchasedAt;
  }

  private async messageView(
    m: Msg,
    side: ConversationSide,
  ): Promise<DirectMessageView> {
    const locked = this.isLocked(m, side);
    return {
      id: m.id,
      mine: m.fromCreator === (side === 'creator'),
      createdAt: m.createdAt.toISOString(),
      locked,
      // Закрытое не отдаём вовсе: ни текста, ни ссылок на файлы.
      text: locked ? '' : m.content.text,
      teaser: m.content.teaser,
      media: locked
        ? []
        : await Promise.all(m.content.media.map((x) => this.media.view(x))),
      mediaCount: countMedia(m.content.media),
      priceTiyin: m.content.priceTiyin,
      purchased: Boolean(m.purchasedAt),
      broadcast: side === 'creator' && m.content.isBroadcast,
    };
  }
}
