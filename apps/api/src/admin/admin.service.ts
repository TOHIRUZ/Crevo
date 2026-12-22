// Админка: списки пользователей, авторов, постов, комментариев, подписок и платежей, модерация и жалобы.
// Каждое действие админа пишется в AdminAction (журнал).
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { ReportAction } from '@crevo/shared';
import { ApiError, badRequest, conflict, notFound } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MediaService } from '../media/media.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Пометка постов, скрытых из-за блокировки автора: при разблокировке их возвращаем. */
export const AUTHOR_BLOCKED = 'author_blocked';

export const PAGE_SIZE = 50;

type Tx = Prisma.TransactionClient;

const pageOf = (raw?: string) => Math.max(Number(raw) || 1, 1);
const paged = <T>(items: T[], total: number, page: number) => ({
  items,
  total,
  page,
  pageSize: PAGE_SIZE,
  pages: Math.max(Math.ceil(total / PAGE_SIZE), 1),
});
const skip = (page: number) => ({ skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE });
const text = (q?: string) => q?.trim().slice(0, 100) || undefined;
const has = (q: string) => ({ contains: q, mode: 'insensitive' as const });

@Injectable()
export class AdminService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(MessagesService) private readonly messages: MessagesService,
  ) {}

  private log(
    tx: Tx,
    admin: Viewer,
    action: string,
    targetType: string,
    targetId: string,
    note?: string | null,
  ) {
    return tx.adminAction.create({
      data: { adminId: admin.userId, action, targetType, targetId, note: note ?? null },
    });
  }

  // ---------- Пользователи ----------

  async users(f: { q?: string; role?: string; status?: string; page?: string }) {
    const page = pageOf(f.page);
    const q = text(f.q);
    const where: Prisma.UserWhereInput = {
      ...(q
        ? {
            OR: [
              { email: has(q) },
              { displayName: has(q) },
              { id: q },
              { creatorProfile: { handle: has(q.replace(/^@/, '')) } },
            ],
          }
        : {}),
      ...(f.role === 'subscriber' || f.role === 'creator' || f.role === 'admin'
        ? { role: f.role }
        : {}),
      ...(f.status === 'blocked'
        ? { blockedAt: { not: null }, deletedAt: null }
        : f.status === 'deleted'
          ? { deletedAt: { not: null } }
          : f.status === 'active'
            ? { blockedAt: null, deletedAt: null }
            : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...skip(page),
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          createdAt: true,
          lastSeenAt: true,
          blockedAt: true,
          blockReason: true,
          deletedAt: true,
          signupClient: true,
          signupCountry: true,
          signupRegion: true,
          creatorProfile: { select: { id: true, handle: true } },
          _count: { select: { subscriptions: true } },
        },
      }),
      this.db.user.count({ where }),
    ]);
    const paid = await this.db.payment.groupBy({
      by: ['subscriberId'],
      where: { subscriberId: { in: rows.map((u) => u.id) }, status: 'succeeded' },
      _sum: { amountTiyin: true },
    });
    const paidBy = new Map(paid.map((p) => [p.subscriberId, p._sum.amountTiyin ?? 0]));
    return paged(
      rows.map(({ _count, ...u }) => ({
        ...u,
        subscriptions: _count.subscriptions,
        paidTiyin: paidBy.get(u.id) ?? 0,
      })),
      total,
      page,
    );
  }

  async user(id: string) {
    const u = await this.db.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        displayName: true,
        role: true,
        createdAt: true,
        lastSeenAt: true,
        blockedAt: true,
        blockReason: true,
        deletedAt: true,
        signupClient: true,
        signupCountry: true,
        signupRegion: true,
        notifyPush: true,
        creatorProfile: { select: { id: true, handle: true, displayName: true } },
      },
    });
    if (!u) throw notFound('Пользователь');
    const [subscriptions, payments, activity, paid, reportsBy, reportsAgainst, actions, devices] =
      await Promise.all([
        this.db.subscription.findMany({
          where: { subscriberId: id },
          orderBy: { updatedAt: 'desc' },
          take: 50,
          include: {
            creator: { select: { handle: true, displayName: true } },
            tier: { select: { title: true, priceMonthlyTiyin: true } },
          },
        }),
        this.db.payment.findMany({
          where: { subscriberId: id },
          orderBy: { createdAt: 'desc' },
          take: 30,
          include: { creator: { select: { handle: true } } },
        }),
        this.db.activityDay.findMany({
          where: { userId: id },
          orderBy: { day: 'desc' },
          take: 60,
        }),
        this.db.payment.aggregate({
          where: { subscriberId: id, status: 'succeeded' },
          _sum: { amountTiyin: true },
          _count: true,
        }),
        this.db.report.count({ where: { reporterId: id } }),
        this.db.report.count({
          where: {
            OR: [
              { comment: { authorId: id } },
              ...(u.creatorProfile
                ? [{ creatorId: u.creatorProfile.id }, { post: { creatorId: u.creatorProfile.id } }]
                : []),
            ],
          },
        }),
        this.db.adminAction.findMany({
          where: { targetType: 'user', targetId: id },
          orderBy: { createdAt: 'desc' },
          take: 20,
          include: { admin: { select: { email: true } } },
        }),
        this.db.pushDevice.findMany({
          where: { userId: id },
          select: { platform: true, lang: true, lastSeenAt: true },
        }),
      ]);
    return {
      ...u,
      paidTiyin: paid._sum.amountTiyin ?? 0,
      paymentsCount: paid._count,
      reportsBy,
      reportsAgainst,
      subscriptions: subscriptions.map((s) => ({
        id: s.id,
        status: s.status,
        creator: s.creator,
        tier: s.tier,
        currentPeriodEnd: s.currentPeriodEnd,
        cancelAtPeriodEnd: s.cancelAtPeriodEnd,
        trialEndsAt: s.trialEndsAt,
        createdAt: s.createdAt,
      })),
      payments: payments.map((p) => ({
        id: p.id,
        createdAt: p.createdAt,
        kind: p.kind,
        status: p.status,
        provider: p.provider,
        amountTiyin: p.amountTiyin,
        error: p.error,
        creatorHandle: p.creator.handle,
      })),
      activity: activity.map((a) => ({
        day: a.day.toISOString().slice(0, 10),
        client: a.client,
        country: a.country,
        region: a.region,
        views: a.views,
        watchedSec: Math.round(a.watchedSec),
      })),
      pushDevices: devices,
      actions: actions.map((a) => ({
        id: a.id,
        action: a.action,
        note: a.note,
        createdAt: a.createdAt,
        admin: a.admin.email,
      })),
    };
  }

  async block(admin: Viewer, id: string, reason: string, now = new Date()) {
    if (id === admin.userId) throw badRequest('cannot_block_self');
    const user = await this.db.user.findUnique({
      where: { id },
      include: { creatorProfile: { select: { id: true } } },
    });
    if (!user || user.deletedAt) throw notFound('Пользователь');
    if (user.role === 'admin') throw new ApiError(HttpStatus.FORBIDDEN, 'cannot_block_admin');
    if (user.blockedAt) throw conflict('already_blocked');
    await this.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { blockedAt: now, blockReason: reason },
      });
      const creatorId = user.creatorProfile?.id;
      if (creatorId) {
        // Автор заблокирован: посты скрываем, продления подписок на него останавливаем
        // (доступ к уже оплаченному периоду формально остаётся, но посты скрыты).
        await tx.post.updateMany({
          where: { creatorId, hiddenAt: null },
          data: { hiddenAt: now, hiddenReason: AUTHOR_BLOCKED },
        });
        await tx.subscription.updateMany({
          where: { creatorId, status: { in: ['active', 'past_due'] } },
          data: { status: 'canceled', cancelAtPeriodEnd: true },
        });
      }
      await this.log(tx, admin, 'block_user', 'user', id, reason);
    });
    return { ok: true };
  }

  async unblock(admin: Viewer, id: string) {
    const user = await this.db.user.findUnique({
      where: { id },
      include: { creatorProfile: { select: { id: true } } },
    });
    if (!user) throw notFound('Пользователь');
    if (!user.blockedAt) throw conflict('not_blocked');
    await this.db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id },
        data: { blockedAt: null, blockReason: null },
      });
      if (user.creatorProfile)
        await tx.post.updateMany({
          where: { creatorId: user.creatorProfile.id, hiddenReason: AUTHOR_BLOCKED },
          data: { hiddenAt: null, hiddenReason: null },
        });
      await this.log(tx, admin, 'unblock_user', 'user', id);
    });
    return { ok: true };
  }

  // ---------- Авторы ----------

  async creators(f: { q?: string; sort?: string; page?: string }) {
    const page = pageOf(f.page);
    const q = text(f.q);
    const params: unknown[] = [];
    let where = `c."deletedAt" IS NULL`;
    if (q) {
      params.push(`%${q.replace(/^@/, '').replace(/[%_\\]/g, '\\$&')}%`);
      where += ` AND (c."handle" ILIKE $1 OR c."displayName" ILIKE $1 OR u."email" ILIKE $1)`;
    }
    const order =
      {
        subs: 'active DESC',
        new: 'c."createdAt" DESC',
        balance: 'balance DESC',
        posts: 'posts DESC',
      }[f.sort ?? ''] ?? 'gmv DESC';
    const rows = await this.db.$queryRawUnsafe<
      {
        id: string;
        handle: string;
        displayName: string;
        email: string;
        userId: string;
        createdAt: Date;
        blockedAt: Date | null;
        gmv: bigint;
        fee: bigint;
        balance: bigint;
        active: bigint;
        posts: bigint;
        tiers: bigint;
        total: bigint;
      }[]
    >(
      `SELECT c."id", c."handle", c."displayName", u."email", u."id" AS "userId", c."createdAt", u."blockedAt",
         COALESCE((SELECT SUM(l."grossTiyin") FROM "LedgerEntry" l WHERE l."creatorId" = c."id" AND l."kind" = 'earning'), 0) AS gmv,
         COALESCE((SELECT SUM(l."feeTiyin") FROM "LedgerEntry" l WHERE l."creatorId" = c."id" AND l."kind" = 'earning'), 0) AS fee,
         COALESCE((SELECT SUM(l."amountTiyin") FROM "LedgerEntry" l WHERE l."creatorId" = c."id"), 0) AS balance,
         (SELECT COUNT(*) FROM "Subscription" s WHERE s."creatorId" = c."id" AND s."status" <> 'expired' AND s."currentPeriodEnd" > now()) AS active,
         (SELECT COUNT(*) FROM "Post" p WHERE p."creatorId" = c."id" AND NOT p."draft") AS posts,
         (SELECT COUNT(*) FROM "Tier" t WHERE t."creatorId" = c."id" AND NOT t."isArchived") AS tiers,
         COUNT(*) OVER () AS total
       FROM "CreatorProfile" c JOIN "User" u ON u."id" = c."userId"
       WHERE ${where}
       ORDER BY ${order}, c."createdAt" DESC
       LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`,
      ...params,
    );
    return paged(
      rows.map(({ total: _t, gmv: _g, fee: _f, balance: _b, active: _a, posts: _p, tiers: _ti, ...r }) => ({
        ...r,
        gmvTiyin: Number(_g),
        feeTiyin: Number(_f),
        balanceTiyin: Number(_b),
        activeSubscriptions: Number(_a),
        posts: Number(_p),
        tiers: Number(_ti),
      })),
      rows[0] ? Number(rows[0].total) : 0,
      page,
    );
  }

  // ---------- Посты ----------

  async posts(f: { q?: string; status?: string; page?: string }) {
    const page = pageOf(f.page);
    const q = text(f.q);
    const where: Prisma.PostWhereInput = {
      ...(q
        ? {
            OR: [
              { title: has(q) },
              { id: q },
              { creator: { handle: has(q.replace(/^@/, '')) } },
            ],
          }
        : {}),
      ...(f.status === 'hidden'
        ? { hiddenAt: { not: null } }
        : f.status === 'reported'
          ? { reports: { some: { status: 'open' } } }
          : f.status === 'draft'
            ? { draft: true }
            : f.status === 'published'
              ? { draft: false, hiddenAt: null, publishedAt: { lte: new Date() } }
              : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.post.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...skip(page),
        include: {
          creator: { select: { handle: true, displayName: true } },
          media: { select: { kind: true } },
          _count: {
            select: {
              watchProgress: true,
              comments: true,
              reports: { where: { status: 'open' } },
              purchases: true,
            },
          },
        },
      }),
      this.db.post.count({ where }),
    ]);
    return paged(
      rows.map((p) => ({
        id: p.id,
        title: p.title,
        creator: p.creator,
        visibility: p.visibility,
        draft: p.draft,
        publishedAt: p.publishedAt,
        createdAt: p.createdAt,
        hiddenAt: p.hiddenAt,
        hiddenReason: p.hiddenReason,
        priceTiyin: p.priceTiyin,
        videos: p.media.filter((m) => m.kind === 'video').length,
        images: p.media.filter((m) => m.kind === 'image').length,
        views: p._count.watchProgress,
        comments: p._count.comments,
        openReports: p._count.reports,
        purchases: p._count.purchases,
      })),
      total,
      page,
    );
  }

  async hidePost(admin: Viewer, id: string, reason: string, now = new Date()) {
    const post = await this.db.post.findUnique({ where: { id } });
    if (!post) throw notFound('Пост');
    await this.db.$transaction(async (tx) => {
      await tx.post.update({
        where: { id },
        data: { hiddenAt: post.hiddenAt ?? now, hiddenReason: reason },
      });
      await this.log(tx, admin, 'hide_post', 'post', id, reason);
    });
    return { ok: true };
  }

  async unhidePost(admin: Viewer, id: string) {
    const post = await this.db.post.findUnique({ where: { id } });
    if (!post) throw notFound('Пост');
    await this.db.$transaction(async (tx) => {
      await tx.post.update({
        where: { id },
        data: { hiddenAt: null, hiddenReason: null },
      });
      await this.log(tx, admin, 'unhide_post', 'post', id);
    });
    return { ok: true };
  }

  // ---------- Комментарии ----------

  async comments(f: { q?: string; status?: string; page?: string }) {
    const page = pageOf(f.page);
    const q = text(f.q);
    const where: Prisma.CommentWhereInput = {
      ...(q ? { OR: [{ body: has(q) }, { author: { email: has(q) } }] } : {}),
      ...(f.status === 'reported' ? { reports: { some: { status: 'open' } } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.comment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...skip(page),
        include: {
          author: { select: { id: true, displayName: true, email: true } },
          post: { select: { id: true, title: true } },
          _count: { select: { likes: true, replies: true, reports: { where: { status: 'open' } } } },
        },
      }),
      this.db.comment.count({ where }),
    ]);
    return paged(
      rows.map((c) => ({
        id: c.id,
        body: c.body,
        createdAt: c.createdAt,
        parentId: c.parentId,
        author: c.author,
        post: c.post,
        likes: c._count.likes,
        replies: c._count.replies,
        openReports: c._count.reports,
      })),
      total,
      page,
    );
  }

  async deleteComment(admin: Viewer, id: string, reason?: string) {
    const c = await this.db.comment.findUnique({ where: { id } });
    if (!c) throw notFound('Комментарий');
    await this.db.$transaction(async (tx) => {
      await tx.comment.delete({ where: { id } });
      await this.log(tx, admin, 'delete_comment', 'comment', id, reason ?? c.body.slice(0, 200));
    });
    return { ok: true };
  }

  // ---------- Жалобы ----------

  async reports(f: { status?: string; page?: string }) {
    const page = pageOf(f.page);
    const status =
      f.status === 'resolved' || f.status === 'dismissed' || f.status === 'open'
        ? f.status
        : f.status === 'all'
          ? undefined
          : 'open';
    const where: Prisma.ReportWhereInput = status ? { status } : {};
    const [rows, total] = await Promise.all([
      this.db.report.findMany({
        where,
        orderBy: { createdAt: status === 'open' ? 'asc' : 'desc' },
        ...skip(page),
        include: {
          reporter: { select: { id: true, displayName: true, email: true } },
          resolvedBy: { select: { email: true } },
          post: {
            select: {
              id: true,
              title: true,
              hiddenAt: true,
              creator: { select: { handle: true, userId: true } },
            },
          },
          comment: {
            select: {
              id: true,
              body: true,
              postId: true,
              author: { select: { id: true, displayName: true } },
            },
          },
          creator: { select: { id: true, handle: true, displayName: true, userId: true } },
          message: {
            select: {
              id: true,
              deletedAt: true,
              content: {
                select: {
                  text: true,
                  teaser: true,
                  media: { orderBy: { position: 'asc' } },
                  sender: { select: { id: true, displayName: true } },
                },
              },
            },
          },
        },
      }),
      this.db.report.count({ where }),
    ]);
    // Файлы личного сообщения показываем только здесь, по жалобе получателя.
    const messageMedia = new Map(
      await Promise.all(
        rows.map(
          async (r) =>
            [
              r.id,
              await Promise.all(
                (r.message?.content.media ?? []).map((m) => this.media.view(m)),
              ),
            ] as const,
        ),
      ),
    );
    return paged(
      rows.map((r) => ({
        id: r.id,
        reason: r.reason,
        details: r.details,
        snapshot: r.snapshot,
        status: r.status,
        action: r.action,
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt,
        resolvedBy: r.resolvedBy?.email ?? null,
        reporter: r.reporter,
        target: r.comment
          ? {
              type: 'comment' as const,
              id: r.comment.id,
              postId: r.comment.postId,
              text: r.comment.body,
              userId: r.comment.author.id,
              userName: r.comment.author.displayName,
            }
          : r.post
            ? {
                type: 'post' as const,
                id: r.post.id,
                postId: r.post.id,
                text: r.post.title,
                hidden: Boolean(r.post.hiddenAt),
                userId: r.post.creator.userId,
                userName: `@${r.post.creator.handle}`,
              }
            : r.creator
              ? {
                  type: 'creator' as const,
                  id: r.creator.id,
                  postId: null,
                  text: r.creator.displayName,
                  userId: r.creator.userId,
                  userName: `@${r.creator.handle}`,
                }
              : r.message
                ? {
                    type: 'message' as const,
                    id: r.message.id,
                    postId: null,
                    text: r.snapshot || r.message.content.text || r.message.content.teaser,
                    hidden: Boolean(r.message.deletedAt),
                    userId: r.message.content.sender.id,
                    userName: r.message.content.sender.displayName,
                    media: messageMedia.get(r.id) ?? [],
                  }
              : { type: 'deleted' as const, id: null, postId: null, text: r.snapshot, userId: null, userName: null },
      })),
      total,
      page,
    );
  }

  /**
   * Разобрать жалобу: «нарушения нет» или меры (скрыть пост, удалить комментарий, заблокировать автора).
   * Остальные открытые жалобы на ту же цель закрываются вместе с ней.
   */
  async resolveReport(admin: Viewer, id: string, action: ReportAction, note?: string) {
    const r = await this.db.report.findUnique({
      where: { id },
      include: {
        post: { select: { id: true, creator: { select: { userId: true } } } },
        comment: { select: { id: true, authorId: true } },
        creator: { select: { userId: true } },
        message: { select: { id: true, content: { select: { senderId: true } } } },
      },
    });
    if (!r) throw notFound('Жалоба');
    if (r.status !== 'open') throw conflict('report_already_resolved');
    const reason = note?.trim() || `Жалоба: ${r.reason}`;
    const sameTarget: Prisma.ReportWhereInput = {
      status: 'open',
      ...(r.commentId
        ? { commentId: r.commentId }
        : r.postId
          ? { postId: r.postId }
          : r.creatorId
            ? { creatorId: r.creatorId }
            : r.messageId
              ? { messageId: r.messageId }
              : { id: r.id }),
    };
    const offender =
      r.comment?.authorId ?? r.post?.creator.userId ?? r.creator?.userId ?? r.message?.content.senderId ?? null;

    switch (action) {
      case 'hide_post':
        if (!r.post) throw badRequest('wrong_action');
        await this.hidePost(admin, r.post.id, reason);
        break;
      case 'block_user':
        if (!offender) throw badRequest('wrong_action');
        await this.block(admin, offender, reason).catch((err: unknown) => {
          // Уже заблокирован: жалобу всё равно закрываем.
          if ((err as { response?: { error?: string } }).response?.error !== 'already_blocked')
            throw err;
        });
        break;
      case 'delete_comment':
        if (!r.comment) throw badRequest('wrong_action');
        break;
      case 'delete_message':
        if (!r.message) throw badRequest('wrong_action');
        await this.messages.removeByAdmin(r.message.id);
        break;
      case 'dismiss':
        break;
    }

    await this.db.$transaction(async (tx) => {
      // Сначала закрываем жалобы, потом удаляем комментарий: ссылка на него обнулится, снимок останется.
      await tx.report.updateMany({
        where: sameTarget,
        data: {
          status: action === 'dismiss' ? 'dismissed' : 'resolved',
          action,
          resolvedById: admin.userId,
          resolvedAt: new Date(),
        },
      });
      await this.log(
        tx,
        admin,
        action === 'dismiss' ? 'dismiss_report' : 'resolve_report',
        'report',
        id,
        note ?? action,
      );
    });
    if (action === 'delete_comment' && r.comment)
      await this.deleteComment(admin, r.comment.id, reason);
    return { ok: true };
  }

  // ---------- Подписки и платежи ----------

  async subscriptions(f: { q?: string; status?: string; page?: string }) {
    const page = pageOf(f.page);
    const q = text(f.q);
    const now = new Date();
    const where: Prisma.SubscriptionWhereInput = {
      ...(q
        ? {
            OR: [
              { subscriber: { email: has(q) } },
              { creator: { handle: has(q.replace(/^@/, '')) } },
            ],
          }
        : {}),
      ...(f.status === 'trial'
        ? { trialEndsAt: { gt: now }, status: { not: 'expired' } }
        : f.status === 'active' ||
            f.status === 'past_due' ||
            f.status === 'canceled' ||
            f.status === 'expired'
          ? { status: f.status }
          : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.subscription.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        ...skip(page),
        include: {
          subscriber: { select: { id: true, email: true, displayName: true } },
          creator: { select: { handle: true, displayName: true } },
          tier: { select: { title: true, priceMonthlyTiyin: true } },
          promoCode: { select: { code: true, percentOff: true } },
          paymentMethod: { select: { cardMask: true } },
        },
      }),
      this.db.subscription.count({ where }),
    ]);
    return paged(
      rows.map((s) => ({
        id: s.id,
        status: s.status,
        subscriber: s.subscriber,
        creator: s.creator,
        tier: s.tier,
        provider: s.provider,
        cardMask: s.paymentMethod?.cardMask ?? null,
        promo: s.promoCode,
        promoPaymentsLeft: s.promoPaymentsLeft,
        currentPeriodEnd: s.currentPeriodEnd,
        trialEndsAt: s.trialEndsAt,
        createdAt: s.createdAt,
      })),
      total,
      page,
    );
  }

  async payments(f: {
    q?: string;
    status?: string;
    kind?: string;
    provider?: string;
    page?: string;
  }) {
    const page = pageOf(f.page);
    const q = text(f.q);
    const where: Prisma.PaymentWhereInput = {
      ...(q
        ? {
            OR: [
              { id: q },
              { providerPaymentId: q },
              { subscriber: { email: has(q) } },
              { creator: { handle: has(q.replace(/^@/, '')) } },
            ],
          }
        : {}),
      ...(f.status === 'pending' || f.status === 'succeeded' || f.status === 'failed'
        ? { status: f.status }
        : {}),
      ...(f.kind === 'initial' ||
      f.kind === 'renewal' ||
      f.kind === 'donation' ||
      f.kind === 'post_purchase'
        ? { kind: f.kind }
        : {}),
      ...(f.provider === 'payme' || f.provider === 'click'
        ? { provider: f.provider }
        : f.provider === 'test'
          ? { provider: null }
          : {}),
    };
    const [rows, total, sum] = await Promise.all([
      this.db.payment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...skip(page),
        include: {
          subscriber: { select: { id: true, email: true } },
          creator: { select: { handle: true } },
          promoCode: { select: { code: true } },
          ledgerEntry: { select: { feeTiyin: true } },
          paymentMethod: { select: { cardMask: true } },
        },
      }),
      this.db.payment.count({ where }),
      this.db.payment.aggregate({ where: { ...where, status: 'succeeded' }, _sum: { amountTiyin: true } }),
    ]);
    return {
      ...paged(
        rows.map((p) => ({
          id: p.id,
          createdAt: p.createdAt,
          kind: p.kind,
          status: p.status,
          provider: p.provider,
          amountTiyin: p.amountTiyin,
          feeTiyin: p.ledgerEntry?.feeTiyin ?? null,
          error: p.error,
          providerPaymentId: p.providerPaymentId,
          cardMask: p.paymentMethod?.cardMask ?? null,
          promo: p.promoCode?.code ?? null,
          subscriber: p.subscriber,
          creatorHandle: p.creator.handle,
        })),
        total,
        page,
      ),
      succeededSumTiyin: sum._sum.amountTiyin ?? 0,
    };
  }

  async audit(f: { page?: string }) {
    const page = pageOf(f.page);
    const [rows, total] = await Promise.all([
      this.db.adminAction.findMany({
        orderBy: { createdAt: 'desc' },
        ...skip(page),
        include: { admin: { select: { email: true, displayName: true } } },
      }),
      this.db.adminAction.count(),
    ]);
    return paged(rows, total, page);
  }
}
