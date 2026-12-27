import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  formatDate,
  isLang,
  type Lang,
  type SetWinbackInput,
  type SubscriptionNotice,
  type SubscriptionNoticeKind,
  type SubscriptionPushData,
  translate,
  type WinbackSettings,
} from '@crevo/shared';
import { randomUUID } from 'node:crypto';
import { ApiError } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import type { SubscriptionReminderKind } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { addDays } from '../subscriptions/promo.js';
import { findWinback, winbackAudience } from '../subscriptions/winback.js';
import {
  ENDED_FRESH_DAYS,
  ENDING_DAYS,
  isDaytime,
  NEW_POSTS_FROM_DAYS,
  NEW_POSTS_TO_DAYS,
  reminderFor,
  TASHKENT_OFFSET_MS,
} from './reminders.js';

const include = {
  tier: { select: { id: true, title: true, isArchived: true } },
  creator: {
    select: {
      id: true,
      handle: true,
      displayName: true,
      deletedAt: true,
      user: { select: { blockedAt: true } },
    },
  },
  paymentMethod: { select: { removedAt: true } },
} as const;

/** Срочность плашек на сайте. */
const ORDER: SubscriptionNoticeKind[] = [
  'payment_failed',
  'no_card',
  'trial_ending',
  'ending',
  'winback',
];

const dayText = (lang: Lang, d: Date) =>
  formatDate(lang, new Date(d.getTime() + TASHKENT_OFFSET_MS), {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });

/**
 * Удержание подписчиков: напоминания пушем, плашки на сайте и скидка ушедшим.
 * В пушах нет цен, скидок и призывов оплатить: приложение ничего не продаёт (правила магазинов).
 * Скидку подписчик видит только на сайте.
 */
@Injectable()
export class RetentionService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- Пуши ----------

  /** Разослать напоминания, время которых пришло. Запускать по расписанию (раз в час) после renewDue. */
  async sendDue(now = new Date()) {
    const result = { reminders: 0 };
    if (!isDaytime(now)) return result;
    const subs = await this.db.subscription.findMany({
      where: {
        OR: [
          {
            status: { in: ['active', 'canceled'] },
            currentPeriodEnd: { gt: now, lte: addDays(now, ENDING_DAYS) },
          },
          { status: 'past_due' },
          {
            status: 'expired',
            endedAt: { gte: addDays(now, -ENDED_FRESH_DAYS) },
          },
          {
            status: 'expired',
            notify: true, // это уже про посты: уважаем колокольчик автора
            endedAt: {
              gte: addDays(now, -NEW_POSTS_TO_DAYS),
              lte: addDays(now, -NEW_POSTS_FROM_DAYS),
            },
          },
        ],
        creator: { deletedAt: null, user: { blockedAt: null } },
        subscriber: {
          deletedAt: null,
          blockedAt: null,
          notifyPush: true,
          pushDevices: { some: {} },
        },
      },
      include: {
        ...include,
        subscriber: {
          select: { pushDevices: { select: { token: true, lang: true } } },
        },
      },
    });

    for (const sub of subs) {
      const reminder = reminderFor({ ...sub, hasCard: hasCard(sub) }, now);
      if (!reminder) continue;
      let posts = 0;
      if (reminder.kind === 'new_posts') {
        posts = await this.db.post.count({
          where: {
            creatorId: sub.creatorId,
            draft: false,
            hiddenAt: null,
            publishedAt: { gt: sub.endedAt!, lte: now },
          },
        });
        if (posts === 0) continue;
      }
      // Забираем напоминание себе: второй раз за этот период оно не уйдёт.
      const claimed = await this.db.subscriptionReminder.createMany({
        data: [
          {
            subscriptionId: sub.id,
            kind: reminder.kind,
            periodEnd: sub.currentPeriodEnd,
            sentAt: now,
          },
        ],
        skipDuplicates: true,
      });
      if (claimed.count === 0) continue;

      const data: SubscriptionPushData = {
        type: 'subscription',
        open: reminder.kind === 'new_posts' ? 'creator' : 'subscriptions',
        handle: sub.creator.handle,
      };
      await this.notifications.sendAll(
        sub.subscriber.pushDevices.map((d) => {
          const lang = isLang(d.lang) ? d.lang : 'ru';
          return {
            to: d.token,
            ...pushText(lang, reminder.kind, {
              name: sub.creator.displayName,
              date: dayText(lang, reminder.until),
              posts,
            }),
            data,
            sound: 'default' as const,
            channelId: 'new-posts',
          };
        }),
      );
      result.reminders++;
    }
    return result;
  }

  // ---------- Плашки на сайте ----------

  async notices(viewer: Viewer, now = new Date()) {
    const subs = await this.db.subscription.findMany({
      where: {
        subscriberId: viewer.userId,
        creator: { deletedAt: null, user: { blockedAt: null } },
      },
      include,
    });
    const items: SubscriptionNotice[] = [];
    for (const sub of subs) {
      const common = {
        subscriptionId: sub.id,
        creator: {
          handle: sub.creator.handle,
          displayName: sub.creator.displayName,
        },
        tier: sub.tier,
      };
      if (sub.status === 'expired') {
        const offer = await findWinback(
          this.db,
          sub.creatorId,
          viewer.userId,
          now,
        );
        if (offer)
          items.push({
            ...common,
            kind: 'winback',
            until: offer.until.toISOString(),
            offer: {
              percentOff: offer.promo.percentOff,
              months: offer.promo.months,
            },
          });
        continue;
      }
      const reminder = reminderFor({ ...sub, hasCard: hasCard(sub) }, now);
      if (!reminder) continue;
      items.push({
        ...common,
        kind: (reminder.kind === 'last_chance'
          ? 'payment_failed'
          : reminder.kind) as SubscriptionNoticeKind,
        until: reminder.until.toISOString(),
        offer: null,
      });
    }
    return items.sort(
      (a, b) =>
        ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
        a.until.localeCompare(b.until),
    );
  }

  // ---------- Настройка скидки автором ----------

  async winback(viewer: Viewer, now = new Date()): Promise<WinbackSettings> {
    const creatorId = this.creatorOf(viewer);
    const [promo, eligible, returned] = await Promise.all([
      this.db.promoCode.findFirst({
        where: { creatorId, winback: true, disabledAt: null },
        orderBy: { createdAt: 'desc' },
      }),
      this.db.subscription.count({ where: winbackAudience(creatorId, now) }),
      this.db.promoRedemption.count({
        where: { promoCode: { creatorId, winback: true } },
      }),
    ]);
    return {
      offer: promo
        ? { percentOff: promo.percentOff, months: promo.months }
        : null,
      eligible,
      returned,
    };
  }

  /** Новый размер скидки это новая запись: у вернувшихся раньше остаётся их прежняя скидка. */
  async setWinback(viewer: Viewer, input: SetWinbackInput, now = new Date()) {
    const creatorId = this.creatorOf(viewer);
    await this.db.$transaction(async (tx) => {
      await tx.promoCode.updateMany({
        where: { creatorId, winback: true, disabledAt: null },
        data: { disabledAt: now },
      });
      if (input.enabled)
        await tx.promoCode.create({
          data: {
            creatorId,
            winback: true,
            code: `winback-${input.percentOff}-${randomUUID().slice(0, 8)}`,
            percentOff: input.percentOff,
            months: input.months,
          },
        });
    });
    return this.winback(viewer, now);
  }

  private creatorOf(viewer: Viewer): string {
    if (!viewer.creatorProfileId)
      throw new ApiError(HttpStatus.FORBIDDEN, 'not_a_creator');
    return viewer.creatorProfileId;
  }
}

const hasCard = (sub: { paymentMethod: { removedAt: Date | null } | null }) =>
  Boolean(sub.paymentMethod && !sub.paymentMethod.removedAt);

function pushText(
  lang: Lang,
  kind: SubscriptionReminderKind,
  v: { name: string; date: string; posts: number },
): { title: string; body: string } {
  const t = (text: string, ...args: unknown[]) =>
    translate(lang, text, ...args);
  switch (kind) {
    case 'ending':
      return {
        title: v.name,
        body: t('Подписка заканчивается, доступ открыт до {0}.', v.date),
      };
    case 'trial_ending':
      return {
        title: v.name,
        body: t(
          'Пробный период заканчивается {0}, потом подписка станет платной. Если она не нужна, отмените её до этой даты.',
          v.date,
        ),
      };
    case 'no_card':
      return {
        title: v.name,
        body: t('К подписке не привязана карта, {0} она не продлится.', v.date),
      };
    case 'payment_failed':
      return {
        title: v.name,
        body: t(
          'Не удалось продлить подписку. Доступ открыт до {0}, мы попробуем ещё раз.',
          v.date,
        ),
      };
    case 'last_chance':
      return {
        title: v.name,
        body: t('Подписка так и не продлилась. Доступ закроется {0}.', v.date),
      };
    case 'ended':
      return {
        title: v.name,
        body: t('Подписка закончилась, закрытые публикации больше недоступны.'),
      };
    case 'new_posts':
      return {
        title: v.name,
        body: t('Новых публикаций, пока вас не было: {0}.', v.posts),
      };
  }
}
