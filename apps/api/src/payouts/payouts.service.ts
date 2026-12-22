// Доходы авторов и выплаты на карты Uzcard и Humo.
// Деньги считаем по журналу LedgerEntry: доход с каждого успешного платежа (за вычетом комиссии),
// минус заявки на выплату, плюс возвраты отклонённых и неудавшихся выплат.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type EarningsView,
  type PayoutStatus,
  payoutCardBrand,
} from '@crevo/shared';
import { ApiError, badRequest, conflict, notFound } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import {
  EARNINGS_CONFIG,
  type EarningsConfig,
  availableAt,
  splitPayment,
} from '../domain/earnings.js';
import type { Payout, PayoutCard, Prisma } from '../generated/prisma/client.js';
import { formatSum } from '../payments/gateway.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  PAYOUT_PROVIDER,
  type PayoutOutcome,
  type PayoutProvider,
  PayoutProviderError,
  type PayoutRequest,
} from './provider.js';

/** Выплату в статусе processing сверяем с провайдером не раньше чем через столько. */
export const PAYOUT_RECONCILE_AFTER_MS = 2 * 60 * 1000;
/** Не больше стольких новых карт в сутки: защита от перебора номеров. */
export const MAX_PAYOUT_CARDS_PER_DAY = 5;

type Tx = Prisma.TransactionClient;
type PayoutWithCard = Payout & { payoutCard: PayoutCard };

const OPEN: PayoutStatus[] = ['requested', 'processing'];

const cardView = (c: PayoutCard) => ({
  id: c.id,
  brand: c.brand,
  cardMask: c.cardMask,
  holderName: c.holderName,
  createdAt: c.createdAt,
});

const payoutView = (p: PayoutWithCard) => ({
  id: p.id,
  amountTiyin: p.amountTiyin,
  status: p.status,
  cardMask: p.payoutCard.cardMask,
  brand: p.payoutCard.brand,
  error: p.error,
  rejectReason: p.rejectReason,
  createdAt: p.createdAt,
  reviewedAt: p.reviewedAt,
  paidAt: p.paidAt,
});

const sum = (v: { _sum: { amountTiyin: number | null } }) =>
  v._sum.amountTiyin ?? 0;

@Injectable()
export class PayoutsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(EARNINGS_CONFIG) private readonly config: EarningsConfig,
    @Inject(PAYOUT_PROVIDER) private readonly provider: PayoutProvider | null,
  ) {}

  /**
   * Начислить автору доход с успешного платежа. Вызывается в той же транзакции, где платёж стал succeeded;
   * paymentId уникален, поэтому повторное начисление невозможно.
   */
  async recordEarning(
    tx: Tx,
    payment: { id: string; creatorId: string; amountTiyin: number },
    paidAt: Date,
  ) {
    const split = splitPayment(payment.amountTiyin, this.config.feeBps);
    await tx.ledgerEntry.create({
      data: {
        creatorId: payment.creatorId,
        kind: 'earning',
        amountTiyin: split.netTiyin,
        grossTiyin: split.grossTiyin,
        feeTiyin: split.feeTiyin,
        feeBps: this.config.feeBps,
        paymentId: payment.id,
        availableAt: availableAt(paidAt, this.config.holdDays),
        createdAt: paidAt,
      },
    });
  }

  // ---------- Автор ----------

  async earnings(viewer: Viewer, now = new Date()): Promise<EarningsView> {
    const creatorId = this.creatorOf(viewer);
    const [available, pending, inPayout, paidOut, lifetime] = await Promise.all(
      [
        this.db.ledgerEntry.aggregate({
          where: { creatorId, availableAt: { lte: now } },
          _sum: { amountTiyin: true },
        }),
        this.db.ledgerEntry.aggregate({
          where: { creatorId, availableAt: { gt: now } },
          _sum: { amountTiyin: true },
        }),
        this.db.payout.aggregate({
          where: { creatorId, status: { in: OPEN } },
          _sum: { amountTiyin: true },
        }),
        this.db.payout.aggregate({
          where: { creatorId, status: 'paid' },
          _sum: { amountTiyin: true },
        }),
        this.db.ledgerEntry.aggregate({
          where: { creatorId, kind: 'earning' },
          _sum: { amountTiyin: true, grossTiyin: true, feeTiyin: true },
          _count: true,
        }),
      ],
    );

    const monthly = await this.db.$queryRaw<
      {
        month: string;
        gross: bigint;
        fee: bigint;
        net: bigint;
        payments: bigint;
      }[]
    >`
      SELECT to_char(date_trunc('month', "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Tashkent'), 'YYYY-MM') AS month,
             COALESCE(SUM("grossTiyin"), 0) AS gross,
             COALESCE(SUM("feeTiyin"), 0) AS fee,
             COALESCE(SUM("amountTiyin"), 0) AS net,
             COUNT(*) AS payments
      FROM "LedgerEntry"
      WHERE "creatorId" = ${creatorId} AND "kind" = 'earning'
      GROUP BY 1 ORDER BY 1 DESC LIMIT 12`;

    const recent = await this.db.ledgerEntry.findMany({
      where: { creatorId, kind: 'earning' },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        payment: {
          select: {
            kind: true,
            subscriber: { select: { displayName: true } },
            tier: { select: { title: true } },
            post: { select: { title: true } },
            course: { select: { title: true } },
            // Подпись платного сообщения показываем автору как название покупки.
            directMessage: { select: { content: { select: { teaser: true } } } },
            message: true,
          },
        },
      },
    });

    return {
      balance: {
        availableTiyin: sum(available),
        pendingTiyin: sum(pending),
        inPayoutTiyin: sum(inPayout),
        paidOutTiyin: sum(paidOut),
      },
      lifetime: {
        grossTiyin: lifetime._sum.grossTiyin ?? 0,
        feeTiyin: lifetime._sum.feeTiyin ?? 0,
        netTiyin: lifetime._sum.amountTiyin ?? 0,
        payments: lifetime._count,
      },
      monthly: monthly.map((m) => ({
        month: m.month,
        grossTiyin: Number(m.gross),
        feeTiyin: Number(m.fee),
        netTiyin: Number(m.net),
        payments: Number(m.payments),
      })),
      recent: recent.map((e) => ({
        id: e.id,
        grossTiyin: e.grossTiyin ?? e.amountTiyin,
        feeTiyin: e.feeTiyin ?? 0,
        netTiyin: e.amountTiyin,
        availableAt: e.availableAt.toISOString(),
        createdAt: e.createdAt.toISOString(),
        subscriberName: e.payment?.subscriber.displayName ?? null,
        tierTitle: e.payment?.tier?.title ?? null,
        postTitle: e.payment?.post?.title ?? null,
        courseTitle: e.payment?.course?.title ?? null,
        message:
          e.payment?.message ??
          (e.payment?.directMessage?.content.teaser || null),
        kind: e.payment?.kind ?? null,
      })),
      rules: {
        feePercent: this.config.feeBps / 100,
        holdDays: this.config.holdDays,
        minPayoutTiyin: this.config.minPayoutTiyin,
        providerLive: this.provider ? this.provider.live : null,
      },
    };
  }

  async listCards(viewer: Viewer) {
    const cards = await this.db.payoutCard.findMany({
      where: { creatorId: this.creatorOf(viewer), removedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return cards.map(cardView);
  }

  async addCard(viewer: Viewer, number: string, now = new Date()) {
    const creatorId = this.creatorOf(viewer);
    const brand = payoutCardBrand(number);
    if (!brand) throw badRequest('unsupported_card');
    const recent = await this.db.payoutCard.count({
      where: {
        creatorId,
        createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
      },
    });
    if (recent >= MAX_PAYOUT_CARDS_PER_DAY)
      throw new ApiError(
        HttpStatus.TOO_MANY_REQUESTS,
        'too_many_attempts',
        'Слишком много карт за сутки. Попробуйте завтра.',
      );
    const provider = this.requireProvider();
    const card = await provider.registerCard(number).catch((err: unknown) => {
      if (err instanceof PayoutProviderError)
        throw new ApiError(
          HttpStatus.UNPROCESSABLE_ENTITY,
          err.code,
          err.message,
        );
      throw new ApiError(
        HttpStatus.BAD_GATEWAY,
        'provider_unavailable',
        'Платёжная система не ответила, попробуйте позже',
      );
    });
    const saved = await this.db.payoutCard.create({
      data: {
        creatorId,
        brand,
        provider: provider.name,
        token: card.token,
        cardMask: card.cardMask,
        holderName: card.holderName,
      },
    });
    return cardView(saved);
  }

  /** Карту можно убрать в любой момент: уже одобренная выплата всё равно уйдёт по сохранённому токену. */
  async removeCard(viewer: Viewer, id: string) {
    const card = await this.db.payoutCard.findUnique({ where: { id } });
    if (!card || card.creatorId !== this.creatorOf(viewer) || card.removedAt)
      throw notFound('Карта');
    await this.db.payoutCard.update({
      where: { id },
      data: { removedAt: new Date() },
    });
    return { ok: true };
  }

  async listPayouts(viewer: Viewer) {
    const rows = await this.db.payout.findMany({
      where: { creatorId: this.creatorOf(viewer) },
      include: { payoutCard: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(payoutView);
  }

  /**
   * Заявка на выплату. Сумма сразу списывается с баланса (запись payout в журнале),
   * чтобы две заявки не вывели одни и те же деньги. Баланс считаем под блокировкой строки автора.
   */
  async requestPayout(
    viewer: Viewer,
    amountTiyin: number,
    payoutCardId: string,
    now = new Date(),
  ) {
    const creatorId = this.creatorOf(viewer);
    this.requireProvider();
    if (amountTiyin < this.config.minPayoutTiyin)
      throw badRequest(
        'below_minimum',
        `Минимальная сумма выплаты ${formatSum(this.config.minPayoutTiyin)}`,
      );
    const card = await this.db.payoutCard.findUnique({
      where: { id: payoutCardId },
    });
    if (!card || card.creatorId !== creatorId || card.removedAt)
      throw notFound('Карта');

    try {
      const payout = await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "CreatorProfile" WHERE "id" = ${creatorId} FOR UPDATE`;
        const open = await tx.payout.count({
          where: { creatorId, status: { in: OPEN } },
        });
        if (open > 0) throw conflict('payout_in_progress');
        const available = sum(
          await tx.ledgerEntry.aggregate({
            where: { creatorId, availableAt: { lte: now } },
            _sum: { amountTiyin: true },
          }),
        );
        if (amountTiyin > available)
          throw new ApiError(
            HttpStatus.UNPROCESSABLE_ENTITY,
            'insufficient_balance',
            `Доступно к выводу ${formatSum(available)}`,
          );
        const created = await tx.payout.create({
          data: { creatorId, payoutCardId, amountTiyin, createdAt: now },
          include: { payoutCard: true },
        });
        await tx.ledgerEntry.create({
          data: {
            creatorId,
            kind: 'payout',
            amountTiyin: -amountTiyin,
            payoutId: created.id,
            availableAt: now,
            createdAt: now,
          },
        });
        return created;
      });
      return payoutView(payout);
    } catch (err) {
      // Две заявки одновременно: вторую остановит уникальный индекс «одна открытая заявка».
      if ((err as { code?: string }).code === 'P2002')
        throw conflict('payout_in_progress');
      throw err;
    }
  }

  /** Автор отменяет заявку, пока её не начали обрабатывать. */
  async cancelPayout(viewer: Viewer, id: string) {
    const payout = await this.db.payout.findUnique({ where: { id } });
    if (!payout || payout.creatorId !== this.creatorOf(viewer))
      throw notFound('Выплата');
    const done = await this.close(id, 'requested', 'canceled', {});
    if (!done) throw conflict('payout_not_cancelable');
    return payoutView(await this.load(id));
  }

  // ---------- Админ ----------

  async adminList(status?: PayoutStatus) {
    const rows = await this.db.payout.findMany({
      where: status ? { status } : {},
      include: {
        payoutCard: true,
        creator: {
          select: {
            id: true,
            handle: true,
            displayName: true,
            user: { select: { email: true } },
          },
        },
      },
      orderBy: { createdAt: status === 'requested' ? 'asc' : 'desc' },
      take: 200,
    });
    return rows.map((p) => ({
      ...payoutView(p),
      holderName: p.payoutCard.holderName,
      provider: p.provider,
      providerPayoutId: p.providerPayoutId,
      creator: {
        id: p.creator.id,
        handle: p.creator.handle,
        displayName: p.creator.displayName,
        email: p.creator.user.email,
      },
    }));
  }

  /**
   * Одобрить и сразу отправить провайдеру. Статус меняем условно (только из requested),
   * поэтому двойной клик или два админа не отправят выплату дважды.
   */
  async approve(admin: Viewer, id: string, now = new Date()) {
    this.requireAdmin(admin);
    const provider = this.requireProvider();
    const claimed = await this.db.payout.updateMany({
      where: { id, status: 'requested' },
      data: {
        status: 'processing',
        reviewedById: admin.userId,
        reviewedAt: now,
        provider: provider.name,
      },
    });
    if (claimed.count === 0) {
      await this.load(id); // 404, если выплаты нет
      throw conflict('payout_not_requested');
    }
    const payout = await this.load(id);
    const outcome = await provider.send(this.payoutRequest(payout));
    await this.apply(id, outcome, now);
    return payoutView(await this.load(id));
  }

  async reject(admin: Viewer, id: string, reason: string, now = new Date()) {
    this.requireAdmin(admin);
    await this.load(id);
    const done = await this.close(id, 'requested', 'rejected', {
      rejectReason: reason,
      reviewedById: admin.userId,
      reviewedAt: now,
    });
    if (!done) throw conflict('payout_not_requested');
    return payoutView(await this.load(id));
  }

  /** Сверить зависшие выплаты (processing) с провайдером. Запускается вместе с продлением подписок. */
  async reconcile(now = new Date()) {
    const result = { paid: 0, failed: 0, processing: 0 };
    if (!this.provider) return result;
    const stuck = await this.db.payout.findMany({
      where: {
        status: 'processing',
        updatedAt: { lte: new Date(now.getTime() - PAYOUT_RECONCILE_AFTER_MS) },
      },
      include: { payoutCard: true },
    });
    for (const p of stuck) {
      const outcome = await this.provider.check(
        this.payoutRequest(p),
        p.providerPayoutId,
      );
      await this.apply(p.id, outcome, now);
      result[outcome.status]++;
    }
    return result;
  }

  // ---------- Внутреннее ----------

  /** Итог от провайдера. Меняет только выплату в processing, повторный вызов безопасен. */
  private async apply(id: string, outcome: PayoutOutcome, now: Date) {
    const providerPayoutId = outcome.providerPayoutId ?? undefined;
    if (outcome.status === 'paid') {
      await this.db.payout.updateMany({
        where: { id, status: 'processing' },
        data: { status: 'paid', paidAt: now, providerPayoutId, error: null },
      });
    } else if (outcome.status === 'failed') {
      await this.close(id, 'processing', 'failed', {
        error: outcome.error,
        providerPayoutId,
      });
    } else if (providerPayoutId) {
      await this.db.payout.updateMany({
        where: { id, status: 'processing' },
        data: { providerPayoutId },
      });
    }
  }

  /** Перевести выплату в конечный статус без выплаты и вернуть деньги на баланс. */
  private async close(
    id: string,
    from: PayoutStatus,
    to: 'canceled' | 'rejected' | 'failed',
    data: Prisma.PayoutUncheckedUpdateManyInput,
  ): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      const claimed = await tx.payout.updateMany({
        where: { id, status: from },
        data: { ...data, status: to },
      });
      if (claimed.count === 0) return false;
      const p = await tx.payout.findUniqueOrThrow({ where: { id } });
      const now = new Date();
      await tx.ledgerEntry.create({
        data: {
          creatorId: p.creatorId,
          kind: 'payout_reversal',
          amountTiyin: p.amountTiyin,
          payoutId: p.id,
          availableAt: now,
          note: to,
        },
      });
      return true;
    });
  }

  private async load(id: string): Promise<PayoutWithCard> {
    const p = await this.db.payout.findUnique({
      where: { id },
      include: { payoutCard: true },
    });
    if (!p) throw notFound('Выплата');
    return p;
  }

  private payoutRequest(p: PayoutWithCard): PayoutRequest {
    return {
      payoutId: p.id,
      amountTiyin: p.amountTiyin,
      cardToken: p.payoutCard.token,
      description: `Crevo: выплата автору ${formatSum(p.amountTiyin)}`,
    };
  }

  private creatorOf(viewer: Viewer): string {
    if (!viewer.creatorProfileId)
      throw new ApiError(HttpStatus.FORBIDDEN, 'not_a_creator');
    return viewer.creatorProfileId;
  }

  private requireAdmin(viewer: Viewer) {
    if (viewer.role !== 'admin')
      throw new ApiError(HttpStatus.FORBIDDEN, 'admin_only');
  }

  private requireProvider(): PayoutProvider {
    if (!this.provider)
      throw new ApiError(
        HttpStatus.SERVICE_UNAVAILABLE,
        'payouts_not_configured',
        'Выплаты пока не подключены',
      );
    return this.provider;
  }
}
