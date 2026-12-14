import { Inject, Injectable } from '@nestjs/common';
import type {
  CreateTierInput,
  CreatorProfileInput,
  UpdateCreatorProfileInput,
  UpdateTierInput,
} from '@crevo/shared';
import { conflict, forbidden, notFound } from '../common/errors.js';
import { type Viewer, isSubscriptionEntitled } from '../domain/access.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** id профиля автора или 403, если зритель не автор. */
export function requireCreator(viewer: Viewer): string {
  if (!viewer.creatorProfileId) throw forbidden('creator_required');
  return viewer.creatorProfileId;
}

@Injectable()
export class CreatorsService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  /** Стать автором: создаёт профиль и меняет роль на creator. */
  async becomeCreator(viewer: Viewer, input: CreatorProfileInput) {
    if (viewer.creatorProfileId) throw conflict('already_creator');
    return this.db.$transaction(async (tx) => {
      const profile = await tx.creatorProfile.create({
        data: { ...input, userId: viewer.userId },
      });
      if (viewer.role !== 'admin') {
        await tx.user.update({
          where: { id: viewer.userId },
          data: { role: 'creator' },
        });
      }
      return profile;
    });
  }

  updateProfile(viewer: Viewer, input: UpdateCreatorProfileInput) {
    return this.db.creatorProfile.update({
      where: { id: requireCreator(viewer) },
      data: input,
    });
  }

  async publicProfile(handle: string, viewer: Viewer | null = null) {
    const profile = await this.db.creatorProfile.findUnique({
      where: { handle: handle.toLowerCase() },
      include: {
        tiers: { where: { isArchived: false }, orderBy: { level: 'asc' } },
        user: { select: { blockedAt: true } },
      },
    });
    if (!profile || profile.deletedAt || profile.user.blockedAt)
      throw notFound('Автор');
    const subscriberCount = await this.db.subscription.count({
      where: {
        creatorId: profile.id,
        status: { in: ['active', 'canceled', 'past_due'] },
        currentPeriodEnd: { gt: new Date() },
      },
    });
    const { userId: _userId, user: _user, ...rest } = profile;
    return {
      ...rest,
      subscriberCount,
      viewer: viewer ? await this.viewerState(viewer, profile.id) : null,
    };
  }

  /** Что видит вошедший зритель на странице автора: своя ли это страница и его подписка. */
  private async viewerState(viewer: Viewer, creatorId: string) {
    const sub = await this.db.subscription.findUnique({
      where: {
        subscriberId_creatorId: { subscriberId: viewer.userId, creatorId },
      },
      include: { tier: { select: { id: true, title: true, level: true } } },
    });
    return {
      isOwner: viewer.creatorProfileId === creatorId,
      subscription:
        sub && isSubscriptionEntitled({ ...sub, tierLevel: sub.tier.level })
          ? {
              id: sub.id,
              status: sub.status,
              currentPeriodEnd: sub.currentPeriodEnd,
              tier: sub.tier,
              /** Колокольчик: пуши о новых постах этого автора. */
              notify: sub.notify,
            }
          : null,
    };
  }

  /** Тариф с кратким профилем автора: для страницы оформления подписки. */
  async publicTier(tierId: string) {
    const tier = await this.db.tier.findUnique({
      where: { id: tierId },
      include: {
        creator: {
          select: {
            id: true,
            handle: true,
            displayName: true,
            avatarUrl: true,
          },
        },
      },
    });
    if (!tier || tier.isArchived) throw notFound('Тариф');
    return tier;
  }

  createTier(viewer: Viewer, input: CreateTierInput) {
    return this.db.tier.create({
      data: { ...input, creatorId: requireCreator(viewer) },
    });
  }

  /**
   * Цену и уровень не меняем: на них завязаны оплаченные подписки и доступ к постам.
   * ДОГАДКА: для новой цены автор создаёт новый тариф и архивирует старый.
   */
  async updateTier(viewer: Viewer, tierId: string, input: UpdateTierInput) {
    const creatorId = requireCreator(viewer);
    const tier = await this.db.tier.findUnique({ where: { id: tierId } });
    if (!tier || tier.creatorId !== creatorId) throw notFound('Тариф');
    return this.db.tier.update({ where: { id: tier.id }, data: input });
  }
}
