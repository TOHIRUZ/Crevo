// Жизненный цикл подписки: оформление, смена тарифа, отмена, возобновление, продление.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ApiError, badRequest, conflict, notFound } from '../common/errors.js';
import {
  DAY_MS,
  PAST_DUE_GRACE_DAYS,
  isSubscriptionEntitled,
} from '../domain/access.js';
import { addMonth, nextPeriod } from '../domain/billing.js';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '../payments/payment-gateway.js';
import { PrismaService } from '../prisma/prisma.service.js';

const withTier = { tier: true } as const;

@Injectable()
export class SubscriptionsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PAYMENT_GATEWAY) private readonly payments: PaymentGateway,
  ) {}

  /**
   * Оформить подписку на тариф или перейти на другой тариф того же автора.
   * ДОГАДКА: при смене тарифа списываем полную цену нового тарифа и начинаем новый период
   * с текущего момента, без пересчёта остатка (proration).
   */
  async subscribe(subscriberId: string, tierId: string, now = new Date()) {
    const tier = await this.db.tier.findUnique({
      where: { id: tierId },
      include: { creator: true },
    });
    if (!tier || tier.isArchived) throw notFound('Тариф');
    if (tier.creator.userId === subscriberId)
      throw badRequest('cannot_subscribe_to_self');

    const key = {
      subscriberId_creatorId: { subscriberId, creatorId: tier.creatorId },
    };
    const existing = await this.db.subscription.findUnique({
      where: key,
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

    const charge = await this.payments.charge({
      subscriberId,
      creatorId: tier.creatorId,
      tierId,
      amountTiyin: tier.priceMonthlyTiyin,
      providerRef: existing?.providerRef,
    });
    if (!charge.ok)
      throw new ApiError(
        HttpStatus.PAYMENT_REQUIRED,
        'payment_failed',
        charge.error,
      );

    const data = {
      tierId,
      status: 'active' as const,
      currentPeriodStart: now,
      currentPeriodEnd: addMonth(now),
      cancelAtPeriodEnd: false,
      provider: this.payments.provider,
      providerRef: charge.providerRef,
    };
    return this.db.subscription.upsert({
      where: key,
      create: { subscriberId, creatorId: tier.creatorId, ...data },
      update: data,
      include: withTier,
    });
  }

  listMine(subscriberId: string) {
    return this.db.subscription.findMany({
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
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Отмена: доступ остаётся до конца оплаченного периода, продления не будет. */
  async cancel(subscriberId: string, subscriptionId: string) {
    const sub = await this.own(subscriberId, subscriptionId);
    if (sub.status === 'expired') throw conflict('subscription_expired');
    return this.db.subscription.update({
      where: { id: sub.id },
      data: { status: 'canceled', cancelAtPeriodEnd: true },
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
      data: { status: 'active', cancelAtPeriodEnd: false },
      include: withTier,
    });
  }

  /**
   * Продление, запускать по расписанию (например, раз в час):
   * - active с истёкшим периодом: списываем; успех -> новый период, ошибка -> past_due;
   * - past_due: повторяем списание, после льготного периода -> expired;
   * - canceled с истёкшим периодом -> expired без списания.
   * ДОГАДКА: подписчиков архивного тарифа продолжаем продлевать по его цене.
   * TODO: блокировка, чтобы два экземпляра не списали дважды (@nestjs/locks или SELECT ... FOR UPDATE).
   */
  async renewDue(now = new Date()) {
    const result = { renewed: 0, pastDue: 0, expired: 0 };

    const canceled = await this.db.subscription.updateMany({
      where: { status: 'canceled', currentPeriodEnd: { lte: now } },
      data: { status: 'expired' },
    });
    result.expired += canceled.count;

    const due = await this.db.subscription.findMany({
      where: {
        status: { in: ['active', 'past_due'] },
        currentPeriodEnd: { lte: now },
      },
      include: withTier,
    });

    for (const sub of due) {
      const charge = await this.payments.charge({
        subscriberId: sub.subscriberId,
        creatorId: sub.creatorId,
        tierId: sub.tierId,
        amountTiyin: sub.tier.priceMonthlyTiyin,
        providerRef: sub.providerRef,
      });

      if (charge.ok) {
        // Новый период считаем от конца прошлого, чтобы дата списания не «уползала».
        // Если подписка долго была past_due, начинаем с текущего момента.
        let period = nextPeriod(sub.currentPeriodEnd);
        if (period.end <= now) period = { start: now, end: addMonth(now) };
        await this.db.subscription.update({
          where: { id: sub.id },
          data: {
            status: 'active',
            currentPeriodStart: period.start,
            currentPeriodEnd: period.end,
            providerRef: charge.providerRef,
          },
        });
        result.renewed++;
        continue;
      }

      const graceOver =
        now.getTime() >=
        sub.currentPeriodEnd.getTime() + PAST_DUE_GRACE_DAYS * DAY_MS;
      await this.db.subscription.update({
        where: { id: sub.id },
        data: { status: graceOver ? 'expired' : 'past_due' },
      });
      if (graceOver) result.expired++;
      else result.pastDue++;
    }
    return result;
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
