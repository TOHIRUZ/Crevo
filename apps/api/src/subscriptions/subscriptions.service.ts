// Жизненный цикл подписки: оформление, смена тарифа, отмена, возобновление, продление, сверка платежей.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { CardProvider, CheckoutQuote, DonateInput } from '@crevo/shared';
import { recordSubscriptionEvents } from '../analytics/subscription-events.js';
import { ApiError, badRequest, conflict, notFound } from '../common/errors.js';
import {
  addDays,
  discounted,
  redeemPromo,
  renewalPrice,
  resolvePromo,
  trialEligible,
} from './promo.js';
import { findWinback } from './winback.js';
import {
  DAY_MS,
  PAST_DUE_GRACE_DAYS,
  canViewCourse,
  canViewPost,
  isSubscriptionEntitled,
  type Viewer,
} from '../domain/access.js';
import { addMonth, nextPeriod } from '../domain/billing.js';
import type { Payment } from '../generated/prisma/client.js';
import type { ChargeOutcome, ChargeRequest } from '../payments/gateway.js';
import { formatSum } from '../payments/gateway.js';
import { PaymentGateways } from '../payments/payment-gateways.service.js';
import { PaymentMethodsService } from '../payments/payment-methods.service.js';
import { PayoutsService } from '../payouts/payouts.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const withTier = { tier: true } as const;

/** Платёж pending старше этого сверяем с провайдером при продлении. */
export const RECONCILE_AFTER_MS = 2 * 60 * 1000;

/** Списаний за продление одной подписки в сутки, вместе с ручными: банки не любят частых отказов. */
export const MAX_RENEWAL_ATTEMPTS_PER_DAY = 5;

const publicPayment = (p: Payment) => ({
  id: p.id,
  kind: p.kind,
  status: p.status,
  amountTiyin: p.amountTiyin,
  provider: p.provider,
  error: p.error,
  subscriptionId: p.subscriptionId,
  createdAt: p.createdAt,
});

@Injectable()
export class SubscriptionsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PaymentGateways) private readonly gateways: PaymentGateways,
    @Inject(PaymentMethodsService)
    private readonly methods: PaymentMethodsService,
    @Inject(PayoutsService) private readonly payouts: PayoutsService,
  ) {}

  /**
   * Оформить подписку на тариф или перейти на другой тариф того же автора, оплатив картой.
   * Ответ: { payment, subscription }. Если payment.status = pending (провайдер не ответил окончательно),
   * subscription = null, а клиент опрашивает GET /payments/:id.
   * ДОГАДКА: при смене тарифа списываем полную цену нового тарифа и начинаем новый период
   * с текущего момента, без пересчёта остатка (proration).
   */
  async subscribe(
    subscriberId: string,
    tierId: string,
    paymentMethodId: string,
    offer: { promoCode?: string; winback?: boolean } = {},
    now = new Date(),
  ) {
    const tier = await this.db.tier.findUnique({
      where: { id: tierId },
      include: {
        creator: { include: { user: { select: { blockedAt: true } } } },
      },
    });
    if (!tier || tier.isArchived || tier.creator.user.blockedAt)
      throw notFound('Тариф');
    if (tier.creator.userId === subscriberId)
      throw badRequest('cannot_subscribe_to_self');

    const existing = await this.db.subscription.findUnique({
      where: {
        subscriberId_creatorId: { subscriberId, creatorId: tier.creatorId },
      },
      include: withTier,
    });
    if (
      existing &&
      existing.tierId === tierId &&
      isSubscriptionEntitled(
        { ...existing, tierLevel: existing.tier.level },
        now,
      )
    ) {
      if (existing.status === 'active') throw conflict('already_subscribed');
      if (existing.status === 'canceled')
        throw conflict('subscription_canceled_use_resume');
      // past_due на тот же тариф: даём оплатить заново.
    }
    const inFlight = await this.db.payment.count({
      where: { subscriberId, creatorId: tier.creatorId, status: 'pending' },
    });
    if (inFlight > 0) throw conflict('payment_in_progress');

    const method = await this.methods.usable(subscriberId, paymentMethodId);
    let promo = await resolvePromo(
      this.db,
      {
        creatorId: tier.creatorId,
        tierId,
        subscriberId,
        code: offer.promoCode,
      },
      now,
    );
    // Скидка на возвращение: только если подписчик видел её при оформлении. Если за это время
    // автор её отключил, не списываем полную цену молча, а просим обновить страницу.
    if (!promo && offer.winback) {
      promo =
        (await findWinback(this.db, tier.creatorId, subscriberId, now))
          ?.promo ?? null;
      if (!promo) throw badRequest('winback_unavailable');
    }

    // Пробный период: подписка сразу, без списания; первое списание при продлении в конце пробного.
    if (!existing && (await trialEligible(this.db, tier, subscriberId))) {
      const subscription = await this.db.$transaction(async (tx) => {
        const sub = await tx.subscription.create({
          data: {
            subscriberId,
            creatorId: tier.creatorId,
            tierId,
            status: 'active',
            currentPeriodStart: now,
            currentPeriodEnd: addDays(now, tier.trialDays),
            trialEndsAt: addDays(now, tier.trialDays),
            trialStartedAt: now,
            provider: method.provider,
            paymentMethodId: method.id,
            promoCodeId: promo?.id ?? null,
            promoPaymentsLeft: promo?.months ?? 0,
          },
          include: withTier,
        });
        if (promo) await redeemPromo(tx, promo.id, subscriberId);
        await recordSubscriptionEvents(tx, [sub], 'started', now);
        return sub;
      });
      return { payment: null, subscription };
    }

    const payment = await this.db.payment.create({
      data: {
        subscriberId,
        creatorId: tier.creatorId,
        tierId,
        subscriptionId: existing?.id ?? null,
        paymentMethodId: method.id,
        provider: method.provider,
        kind: 'initial',
        amountTiyin: promo
          ? discounted(tier.priceMonthlyTiyin, promo.percentOff)
          : tier.priceMonthlyTiyin,
        promoCodeId: promo?.id ?? null,
        createdAt: now,
      },
    });
    const outcome = await this.gateways
      .get(method.provider as CardProvider)
      .charge(
        this.chargeRequest(
          payment,
          method.token,
          tier.creator.displayName,
          tier.title,
        ),
      );
    const settled = await this.settle(payment.id, outcome, now);

    if (settled.payment.status === 'failed')
      throw new ApiError(
        HttpStatus.PAYMENT_REQUIRED,
        'payment_failed',
        settled.payment.error ?? 'payment_failed',
      );
    return settled;
  }

  // ---------- Разовые платежи (только сайт) ----------

  /** Донат автору: разовое списание с привязанной карты, автор получает долю как с подписки. */
  async donate(
    subscriberId: string,
    creatorId: string,
    input: DonateInput,
    now = new Date(),
  ) {
    const creator = await this.db.creatorProfile.findUnique({
      where: { id: creatorId },
      include: { user: { select: { blockedAt: true } } },
    });
    if (!creator || creator.deletedAt || creator.user.blockedAt)
      throw notFound('Автор');
    if (creator.userId === subscriberId)
      throw badRequest('cannot_donate_to_self');
    const method = await this.methods.usable(
      subscriberId,
      input.paymentMethodId,
    );
    const payment = await this.db.payment.create({
      data: {
        subscriberId,
        creatorId,
        paymentMethodId: method.id,
        provider: method.provider,
        kind: 'donation',
        amountTiyin: input.amountTiyin,
        message: input.message || null,
        createdAt: now,
      },
    });
    return this.chargeOnce(
      payment,
      method,
      creator.displayName,
      'поддержка автора',
      now,
    );
  }

  /** Покупка отдельного закрытого поста: доступ навсегда, без подписки. */
  async purchasePost(
    viewer: Viewer,
    postId: string,
    paymentMethodId: string,
    now = new Date(),
  ) {
    const post = await this.db.post.findUnique({
      where: { id: postId },
      include: {
        creator: true,
        minTier: { select: { level: true } },
      },
    });
    if (
      !post ||
      post.creator.deletedAt ||
      post.draft ||
      post.hiddenAt ||
      post.publishedAt > now
    )
      throw notFound('Пост');
    if (!post.priceTiyin || post.visibility === 'public')
      throw badRequest('not_for_sale');
    const [sub, bought] = await Promise.all([
      this.db.subscription.findUnique({
        where: {
          subscriberId_creatorId: {
            subscriberId: viewer.userId,
            creatorId: post.creatorId,
          },
        },
        include: { tier: { select: { level: true } } },
      }),
      this.db.postPurchase.findUnique({
        where: { postId_userId: { postId, userId: viewer.userId } },
      }),
    ]);
    const access = canViewPost(
      viewer,
      {
        ...post,
        minTierLevel: post.minTier?.level,
        purchased: Boolean(bought),
      },
      sub ? { ...sub, tierLevel: sub.tier.level } : null,
      now,
    );
    if (access.allowed) throw conflict('already_has_access');
    const inFlight = await this.db.payment.count({
      where: { subscriberId: viewer.userId, postId, status: 'pending' },
    });
    if (inFlight > 0) throw conflict('payment_in_progress');

    const method = await this.methods.usable(viewer.userId, paymentMethodId);
    const payment = await this.db.payment.create({
      data: {
        subscriberId: viewer.userId,
        creatorId: post.creatorId,
        postId,
        paymentMethodId: method.id,
        provider: method.provider,
        kind: 'post_purchase',
        amountTiyin: post.priceTiyin,
        createdAt: now,
      },
    });
    return this.chargeOnce(
      payment,
      method,
      post.creator.displayName,
      `пост «${post.title.slice(0, 60)}»`,
      now,
    );
  }

  /** Покупка онлайн-курса: доступ ко всем урокам навсегда, без подписки. Только сайт. */
  async purchaseCourse(
    viewer: Viewer,
    courseId: string,
    paymentMethodId: string,
    now = new Date(),
  ) {
    const course = await this.db.course.findUnique({
      where: { id: courseId },
      include: {
        creator: { include: { user: { select: { blockedAt: true } } } },
        minTier: { select: { level: true } },
      },
    });
    if (
      !course ||
      course.creator.deletedAt ||
      course.creator.user.blockedAt ||
      course.draft ||
      course.hiddenAt
    )
      throw notFound('Курс');
    if (!course.priceTiyin || course.access === 'free')
      throw badRequest('not_for_sale');
    const [sub, bought] = await Promise.all([
      this.db.subscription.findUnique({
        where: {
          subscriberId_creatorId: {
            subscriberId: viewer.userId,
            creatorId: course.creatorId,
          },
        },
        include: { tier: { select: { level: true } } },
      }),
      this.db.coursePurchase.findUnique({
        where: { courseId_userId: { courseId, userId: viewer.userId } },
      }),
    ]);
    // Подписчику, которому курс уже открыт подпиской, тоже даём купить: подписка может закончиться.
    // Не даём купить только тем, у кого доступ навсегда (купил, автор, админ).
    const access = canViewCourse(
      viewer,
      {
        creatorId: course.creatorId,
        access: course.access,
        minTierLevel: course.minTier?.level,
        purchased: Boolean(bought),
      },
      sub ? { ...sub, tierLevel: sub.tier.level } : null,
      now,
    );
    if (access.allowed && access.reason !== 'subscribed')
      throw conflict('already_has_access');
    const inFlight = await this.db.payment.count({
      where: { subscriberId: viewer.userId, courseId, status: 'pending' },
    });
    if (inFlight > 0) throw conflict('payment_in_progress');

    const method = await this.methods.usable(viewer.userId, paymentMethodId);
    const payment = await this.db.payment.create({
      data: {
        subscriberId: viewer.userId,
        creatorId: course.creatorId,
        courseId,
        paymentMethodId: method.id,
        provider: method.provider,
        kind: 'course_purchase',
        amountTiyin: course.priceTiyin,
        createdAt: now,
      },
    });
    return this.chargeOnce(
      payment,
      method,
      course.creator.displayName,
      `курс «${course.title.slice(0, 60)}»`,
      now,
    );
  }

  /**
   * Оплата личного сообщения: открывается навсегда, даже если подписка закончится. Только сайт.
   * Строку сообщения блокируем: двойное нажатие не спишет деньги дважды, а автор не удалит
   * сообщение, пока идёт оплата.
   */
  async purchaseMessage(
    viewer: Viewer,
    messageId: string,
    paymentMethodId: string,
    now = new Date(),
  ) {
    const message = await this.db.directMessage.findUnique({
      where: { id: messageId },
      include: {
        content: true,
        conversation: {
          include: {
            creator: { include: { user: { select: { blockedAt: true } } } },
          },
        },
      },
    });
    const creator = message?.conversation.creator;
    if (
      !message ||
      !creator ||
      message.deletedAt ||
      message.conversation.userId !== viewer.userId ||
      creator.deletedAt ||
      creator.user.blockedAt
    )
      throw notFound('Сообщение');
    const price = message.content.priceTiyin;
    if (!price || !message.fromCreator) throw badRequest('not_for_sale');
    if (message.purchasedAt) throw conflict('already_has_access');

    const method = await this.methods.usable(viewer.userId, paymentMethodId);
    const payment = await this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<
        { purchasedAt: Date | null; deletedAt: Date | null }[]
      >`SELECT "purchasedAt", "deletedAt" FROM "DirectMessage" WHERE "id" = ${messageId} FOR UPDATE`;
      if (!row || row.deletedAt) throw notFound('Сообщение');
      if (row.purchasedAt) throw conflict('already_has_access');
      const inFlight = await tx.payment.count({
        where: { messageId, status: 'pending' },
      });
      if (inFlight > 0) throw conflict('payment_in_progress');
      return tx.payment.create({
        data: {
          subscriberId: viewer.userId,
          creatorId: creator.id,
          messageId,
          paymentMethodId: method.id,
          provider: method.provider,
          kind: 'message_purchase',
          amountTiyin: price,
          createdAt: now,
        },
      });
    });
    return this.chargeOnce(
      payment,
      method,
      creator.displayName,
      'личное сообщение',
      now,
    );
  }

  private async chargeOnce(
    payment: Payment,
    method: { provider: string; token: string },
    creatorName: string,
    what: string,
    now: Date,
  ) {
    const outcome = await this.gateways
      .get(method.provider as CardProvider)
      .charge(this.chargeRequest(payment, method.token, creatorName, '', what));
    const settled = await this.settle(payment.id, outcome, now);
    if (settled.payment.status === 'failed')
      throw new ApiError(
        HttpStatus.PAYMENT_REQUIRED,
        'payment_failed',
        settled.payment.error ?? 'payment_failed',
      );
    return settled;
  }

  /**
   * Сколько и когда спишем при оформлении: пробный период (если положен) и скидка по промокоду.
   * Для гостя (без входа) пробный период показываем как доступный.
   */
  async quote(
    subscriberId: string | null,
    tierId: string,
    promoCode?: string,
    now = new Date(),
  ): Promise<CheckoutQuote> {
    const tier = await this.db.tier.findUnique({ where: { id: tierId } });
    if (!tier || tier.isArchived) throw notFound('Тариф');
    const promo = promoCode
      ? await resolvePromo(
          this.db,
          {
            creatorId: tier.creatorId,
            tierId,
            subscriberId: subscriberId ?? '',
            code: promoCode,
          },
          now,
        )
      : subscriberId
        ? ((await findWinback(this.db, tier.creatorId, subscriberId, now))
            ?.promo ?? null)
        : null;
    const trial = subscriberId
      ? await trialEligible(this.db, tier, subscriberId)
      : tier.trialDays > 0;
    return {
      tierId,
      priceTiyin: tier.priceMonthlyTiyin,
      trialDays: trial ? tier.trialDays : 0,
      promo: promo
        ? {
            code: promo.winback ? null : promo.code,
            percentOff: promo.percentOff,
            months: promo.months,
          }
        : null,
      firstChargeTiyin: promo
        ? discounted(tier.priceMonthlyTiyin, promo.percentOff)
        : tier.priceMonthlyTiyin,
      firstChargeAt: (trial ? addDays(now, tier.trialDays) : now).toISOString(),
    };
  }

  /** Состояние платежа для подписчика; pending сверяем с провайдером. */
  async getPayment(subscriberId: string, paymentId: string, now = new Date()) {
    const payment = await this.db.payment.findUnique({
      where: { id: paymentId },
    });
    if (!payment || payment.subscriberId !== subscriberId)
      throw notFound('Платёж');
    if (payment.status === 'pending') return this.reconcile(payment, now);
    const subscription = payment.subscriptionId
      ? await this.db.subscription.findUnique({
          where: { id: payment.subscriptionId },
          include: withTier,
        })
      : null;
    return { payment: publicPayment(payment), subscription };
  }

  async listPayments(subscriberId: string) {
    const rows = await this.db.payment.findMany({
      where: { subscriberId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(publicPayment);
  }

  async listMine(subscriberId: string) {
    const rows = await this.db.subscription.findMany({
      where: { subscriberId },
      include: {
        tier: true,
        creator: {
          select: {
            id: true,
            handle: true,
            displayName: true,
            avatarUrl: true,
          },
        },
        paymentMethod: {
          select: { id: true, provider: true, cardMask: true, removedAt: true },
        },
        promoCode: { select: { id: true, percentOff: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(({ promoCode, ...sub }) => ({
      ...sub,
      /** Сколько спишем при следующем продлении, с учётом промокода. */
      renewalTiyin: renewalPrice({ ...sub, promoCode }).amountTiyin,
    }));
  }

  /**
   * Отмена: доступ остаётся до конца оплаченного периода, продления не будет.
   * past_due отменить тоже можно: повторных списаний больше не будет, доступ закрывается сразу.
   */
  async cancel(subscriberId: string, subscriptionId: string, now = new Date()) {
    const sub = await this.own(subscriberId, subscriptionId);
    if (sub.status === 'expired') throw conflict('subscription_expired');
    return this.db.subscription.update({
      where: { id: sub.id },
      data: {
        status: 'canceled',
        cancelAtPeriodEnd: true,
        canceledAt: sub.canceledAt ?? now,
      },
      include: withTier,
    });
  }

  /** Возобновить отменённую подписку, пока период не закончился (без списания). */
  async resume(subscriberId: string, subscriptionId: string, now = new Date()) {
    const sub = await this.own(subscriberId, subscriptionId);
    if (sub.status !== 'canceled' || sub.currentPeriodEnd <= now)
      throw conflict('cannot_resume');
    return this.db.subscription.update({
      where: { id: sub.id },
      data: { status: 'active', cancelAtPeriodEnd: false, canceledAt: null },
      include: withTier,
    });
  }

  /** Сменить карту для продлений. Если подписка past_due, следующее продление спишет с новой карты. */
  async changePaymentMethod(
    subscriberId: string,
    subscriptionId: string,
    paymentMethodId: string,
  ) {
    const sub = await this.own(subscriberId, subscriptionId);
    const method = await this.methods.usable(subscriberId, paymentMethodId);
    return this.db.subscription.update({
      where: { id: sub.id },
      data: { paymentMethodId: method.id, provider: method.provider },
      include: withTier,
    });
  }

  /**
   * Продление, запускать по расписанию (например, раз в час):
   * - canceled с истёкшим периодом -> expired без списания;
   * - зависшие pending-платежи сверяем с провайдером;
   * - active/past_due с истёкшим периодом: списываем с привязанной карты; успех -> новый период,
   *   ошибка -> past_due, после льготного периода -> expired.
   * Повторное списание для past_due раз в сутки, см. chargeRenewal.
   * ДОГАДКА: подписчиков архивного тарифа продолжаем продлевать по его цене.
   */
  async renewDue(now = new Date()) {
    const result = {
      renewed: 0,
      pastDue: 0,
      expired: 0,
      pending: 0,
      reconciled: 0,
    };

    const ending = await this.db.subscription.findMany({
      where: { status: 'canceled', currentPeriodEnd: { lte: now } },
      select: { id: true, creatorId: true, subscriberId: true },
    });
    if (ending.length > 0) {
      await this.db.$transaction(async (tx) => {
        const canceled = await tx.subscription.updateMany({
          where: {
            id: { in: ending.map((s) => s.id) },
            status: 'canceled',
          },
          data: { status: 'expired', endedAt: now },
        });
        result.expired += canceled.count;
        await recordSubscriptionEvents(tx, ending, 'ended', now);
      });
    }

    const stale = await this.db.payment.findMany({
      where: {
        status: 'pending',
        createdAt: { lte: new Date(now.getTime() - RECONCILE_AFTER_MS) },
      },
    });
    for (const p of stale) {
      const r = await this.reconcile(p, now);
      if (r.payment.status !== 'pending') result.reconciled++;
    }

    const due = await this.db.subscription.findMany({
      where: {
        status: { in: ['active', 'past_due'] },
        currentPeriodEnd: { lte: now },
      },
      select: { id: true },
    });

    for (const { id } of due) {
      const settled = await this.chargeRenewal(id, now, 'auto');
      if (!settled) continue; // уже пробовали в эти сутки или списание идёт
      const status = settled.subscription?.status;
      if (settled.payment.status === 'pending') result.pending++;
      else if (settled.payment.status === 'succeeded') result.renewed++;
      else if (status === 'expired') result.expired++;
      else result.pastDue++;
    }
    return result;
  }

  /**
   * «Оплатить сейчас» для подписки, у которой не прошло продление (past_due): списываем выбранной
   * картой сразу, не дожидаясь автоматической попытки. Карта запоминается и для следующих продлений.
   * Цена и скидка те же, что у продления; новый период идёт от конца прошлого.
   */
  async retryPayment(
    subscriberId: string,
    subscriptionId: string,
    paymentMethodId: string,
    now = new Date(),
  ) {
    const sub = await this.own(subscriberId, subscriptionId);
    if (sub.status !== 'past_due') throw conflict('nothing_to_retry');
    const recent = await this.db.payment.count({
      where: {
        subscriptionId: sub.id,
        kind: 'renewal',
        createdAt: { gt: new Date(now.getTime() - DAY_MS) },
      },
    });
    if (recent >= MAX_RENEWAL_ATTEMPTS_PER_DAY)
      throw new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'too_many_attempts');
    await this.changePaymentMethod(subscriberId, sub.id, paymentMethodId);

    const settled = await this.chargeRenewal(sub.id, now, 'manual');
    if (!settled) throw conflict('payment_in_progress');
    if (settled.payment.status === 'failed')
      throw new ApiError(
        HttpStatus.PAYMENT_REQUIRED,
        'payment_failed',
        settled.payment.error ?? 'payment_failed',
      );
    return settled;
  }

  /**
   * Одна попытка списать продление. null: пробовать сейчас нельзя.
   *
   * Защита от двойного списания, когда cron и «Оплатить сейчас» пришли одновременно: ключ попытки
   * это её номер внутри периода. Сначала считаем номер, потом перечитываем подписку. Если другая
   * попытка появилась после подсчёта, ключ совпадёт и запись не создастся; если до него, мы увидим
   * её как pending или увидим уже продлённую подписку.
   */
  private async chargeRenewal(
    subscriptionId: string,
    now: Date,
    mode: 'auto' | 'manual',
  ) {
    const before = await this.db.subscription.findUniqueOrThrow({
      where: { id: subscriptionId },
      select: { currentPeriodEnd: true },
    });
    const end = before.currentPeriodEnd;
    const prefix = `renew:${subscriptionId}:${end.toISOString()}:`;
    const attempts = { idempotencyKey: { startsWith: prefix } };
    const number = (await this.db.payment.count({ where: attempts })) + 1;

    const pending = await this.db.payment.count({
      where: { subscriptionId, status: 'pending' },
    });
    if (pending > 0) return null; // ждём сверки, чтобы не списать дважды

    if (mode === 'auto') {
      // Одна попытка на каждые сутки после конца периода: сразу, через 24, 48 и 72 часа.
      // Последняя совпадает с концом льготного периода. Ручная попытка засчитывается.
      const days = Math.floor((now.getTime() - end.getTime()) / DAY_MS);
      const windowStart = new Date(end.getTime() + days * DAY_MS);
      const tried = await this.db.payment.count({
        where: { ...attempts, createdAt: { gte: windowStart } },
      });
      if (tried > 0) return null;
    }

    const sub = await this.db.subscription.findUniqueOrThrow({
      where: { id: subscriptionId },
      include: {
        tier: true,
        creator: true,
        paymentMethod: true,
        promoCode: true,
      },
    });
    if (
      sub.currentPeriodEnd.getTime() !== end.getTime() ||
      end > now ||
      (sub.status !== 'active' && sub.status !== 'past_due')
    )
      return null;

    const method =
      sub.paymentMethod && !sub.paymentMethod.removedAt
        ? sub.paymentMethod
        : null;
    let payment: Payment;
    try {
      payment = await this.db.payment.create({
        data: {
          subscriberId: sub.subscriberId,
          creatorId: sub.creatorId,
          tierId: sub.tierId,
          subscriptionId: sub.id,
          paymentMethodId: method?.id ?? null,
          provider: method?.provider ?? null,
          kind: 'renewal',
          ...renewalPrice(sub),
          idempotencyKey: `${prefix}${number}`,
          createdAt: now,
        },
      });
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return null; // списывает кто-то другой
      throw err;
    }

    const outcome: ChargeOutcome = method
      ? await this.gateways
          .get(method.provider as CardProvider)
          .charge(
            this.chargeRequest(
              payment,
              method.token,
              sub.creator.displayName,
              sub.tier.title,
            ),
          )
      : { status: 'failed', error: 'no_payment_method' };
    return this.settle(payment.id, outcome, now);
  }

  /** Сверить pending-платёж с провайдером и применить итог. */
  private async reconcile(payment: Payment, now: Date) {
    const method = payment.paymentMethodId
      ? await this.db.paymentMethod.findUnique({
          where: { id: payment.paymentMethodId },
        })
      : null;
    const outcome: ChargeOutcome =
      method && payment.provider
        ? await this.gateways
            .get(payment.provider as CardProvider)
            .check(
              this.chargeRequest(payment, method.token, '', ''),
              payment.providerPaymentId,
            )
        : { status: 'failed', error: 'no_payment_method' };
    return this.settle(payment.id, outcome, now);
  }

  /**
   * Записать итог списания и применить его к подписке. Платёж меняется только из pending,
   * поэтому повторный вызов (две сверки подряд) ничего не испортит.
   */
  private async settle(paymentId: string, outcome: ChargeOutcome, now: Date) {
    return this.db.$transaction(async (tx) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: 'pending' },
        data: {
          status: outcome.status,
          providerPaymentId: outcome.providerPaymentId ?? undefined,
          error: outcome.status === 'failed' ? outcome.error : null,
        },
      });
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: paymentId },
      });
      const current = payment.subscriptionId
        ? await tx.subscription.findUnique({
            where: { id: payment.subscriptionId },
          })
        : null;
      if (claimed.count === 0 || payment.status === 'pending') {
        const subscription = current
          ? await tx.subscription.findUnique({
              where: { id: current.id },
              include: withTier,
            })
          : null;
        return { payment: publicPayment(payment), subscription };
      }

      // Доход автора (за вычетом комиссии) начисляем в той же транзакции, что и успех платежа.
      if (payment.status === 'succeeded')
        await this.payouts.recordEarning(tx, payment, now);

      // Купленный пост открывается навсегда.
      if (
        payment.kind === 'post_purchase' &&
        payment.status === 'succeeded' &&
        payment.postId
      )
        await tx.postPurchase.createMany({
          data: [
            {
              postId: payment.postId,
              userId: payment.subscriberId,
              paymentId: payment.id,
            },
          ],
          skipDuplicates: true,
        });

      // Купленный курс открывается навсегда.
      if (
        payment.kind === 'course_purchase' &&
        payment.status === 'succeeded' &&
        payment.courseId
      )
        await tx.coursePurchase.createMany({
          data: [
            {
              courseId: payment.courseId,
              userId: payment.subscriberId,
              paymentId: payment.id,
            },
          ],
          skipDuplicates: true,
        });

      // Оплаченное личное сообщение открывается навсегда.
      if (
        payment.kind === 'message_purchase' &&
        payment.status === 'succeeded' &&
        payment.messageId
      )
        await tx.directMessage.updateMany({
          where: { id: payment.messageId, purchasedAt: null },
          data: { purchasedAt: now },
        });

      let subscriptionId = current?.id ?? null;
      if (
        payment.kind === 'initial' &&
        payment.status === 'succeeded' &&
        payment.tierId
      ) {
        const data = {
          tierId: payment.tierId,
          status: 'active' as const,
          currentPeriodStart: now,
          currentPeriodEnd: addMonth(now),
          cancelAtPeriodEnd: false,
          provider: payment.provider,
          providerRef: null,
          paymentMethodId: payment.paymentMethodId,
          trialEndsAt: null,
          canceledAt: null,
          endedAt: null,
          // Первый платёж со скидкой уже прошёл: осталось months - 1.
          promoCodeId: payment.promoCodeId,
          promoPaymentsLeft: 0,
        };
        if (payment.promoCodeId) {
          const promo = await tx.promoCode.findUnique({
            where: { id: payment.promoCodeId },
          });
          data.promoPaymentsLeft = Math.max((promo?.months ?? 1) - 1, 0);
          await redeemPromo(tx, payment.promoCodeId, payment.subscriberId);
        }
        const sub = await tx.subscription.upsert({
          where: {
            subscriberId_creatorId: {
              subscriberId: payment.subscriberId,
              creatorId: payment.creatorId,
            },
          },
          create: {
            subscriberId: payment.subscriberId,
            creatorId: payment.creatorId,
            ...data,
          },
          update: data,
        });
        subscriptionId = sub.id;
        await recordSubscriptionEvents(tx, [sub], 'started', now);
        await tx.payment.update({
          where: { id: payment.id },
          data: { subscriptionId },
        });
      } else if (payment.kind === 'renewal' && current) {
        if (payment.status === 'succeeded') {
          // Новый период считаем от конца прошлого, чтобы дата списания не «уползала».
          // Если подписка долго была past_due, начинаем с текущего момента.
          let period = nextPeriod(current.currentPeriodEnd);
          if (period.end <= now) period = { start: now, end: addMonth(now) };
          await tx.subscription.update({
            where: { id: current.id },
            data: {
              // Отменили, пока списание было в обработке: деньги списаны, период продлеваем,
              // но следующего продления не будет.
              status: current.cancelAtPeriodEnd ? 'canceled' : 'active',
              currentPeriodStart: period.start,
              currentPeriodEnd: period.end,
              trialEndsAt: null,
              // Первая оплата после пробного периода: пробный сконвертировался.
              ...(current.trialEndsAt ? { trialConvertedAt: now } : {}),
              ...(payment.promoCodeId
                ? {
                    promoPaymentsLeft: Math.max(
                      current.promoPaymentsLeft - 1,
                      0,
                    ),
                  }
                : {}),
            },
          });
        } else if (
          current.status === 'active' ||
          current.status === 'past_due'
        ) {
          const graceOver =
            now.getTime() >=
            current.currentPeriodEnd.getTime() + PAST_DUE_GRACE_DAYS * DAY_MS;
          await tx.subscription.update({
            where: { id: current.id },
            data: graceOver
              ? { status: 'expired', endedAt: now }
              : { status: 'past_due' },
          });
          if (graceOver)
            await recordSubscriptionEvents(tx, [current], 'ended', now);
        }
      }

      const subscription = subscriptionId
        ? await tx.subscription.findUnique({
            where: { id: subscriptionId },
            include: withTier,
          })
        : null;
      return { payment: publicPayment(payment), subscription };
    });
  }

  /** Текст чека: tierTitle для подписки, иначе what («поддержка автора», «пост …»). */
  private chargeRequest(
    payment: Payment,
    token: string,
    creatorName: string,
    tierTitle: string,
    what?: string,
  ): ChargeRequest {
    const sum = formatSum(payment.amountTiyin);
    return {
      paymentId: payment.id,
      amountTiyin: payment.amountTiyin,
      token,
      description: what
        ? `Crevo: ${what}, ${creatorName}, ${sum}`
        : `Crevo: подписка на ${creatorName}, тариф «${tierTitle}», ${sum}`,
      createdAt: payment.createdAt,
    };
  }

  private async own(subscriberId: string, subscriptionId: string) {
    const sub = await this.db.subscription.findUnique({
      where: { id: subscriptionId },
    });
    // Чужую подписку показываем как несуществующую, чтобы не раскрывать id.
    if (!sub || sub.subscriberId !== subscriberId) throw notFound('Подписка');
    return sub;
  }
}
