// Промокоды автора: создание, список с числом использований, отключение.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { CreatePromoCodeInput, PromoCodeView } from '@crevo/shared';
import { ApiError, badRequest, conflict, notFound } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import type { PromoCode } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const view = (
  p: PromoCode & { tier: { id: string; title: string } | null },
): PromoCodeView => ({
  id: p.id,
  code: p.code,
  percentOff: p.percentOff,
  months: p.months,
  tier: p.tier,
  maxRedemptions: p.maxRedemptions,
  redeemedCount: p.redeemedCount,
  expiresAt: p.expiresAt?.toISOString() ?? null,
  disabled: Boolean(p.disabledAt),
  createdAt: p.createdAt.toISOString(),
});

const withTier = { tier: { select: { id: true, title: true } } } as const;

@Injectable()
export class PromoService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async list(viewer: Viewer) {
    const rows = await this.db.promoCode.findMany({
      where: { creatorId: this.creatorOf(viewer), winback: false },
      include: withTier,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(view);
  }

  async create(viewer: Viewer, input: CreatePromoCodeInput) {
    const creatorId = this.creatorOf(viewer);
    if (input.tierId) {
      const tier = await this.db.tier.findUnique({
        where: { id: input.tierId },
      });
      if (!tier || tier.creatorId !== creatorId || tier.isArchived)
        throw badRequest('invalid_tier');
    }
    if (input.expiresAt && input.expiresAt <= new Date())
      throw badRequest('validation_error', 'expiresAt: дата уже прошла');
    try {
      const row = await this.db.promoCode.create({
        data: {
          creatorId,
          code: input.code,
          percentOff: input.percentOff,
          months: input.months,
          tierId: input.tierId ?? null,
          maxRedemptions: input.maxRedemptions ?? null,
          expiresAt: input.expiresAt ?? null,
        },
        include: withTier,
      });
      return view(row);
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002')
        throw conflict('promo_code_taken');
      throw err;
    }
  }

  /** Отключить или включить код. Скидка у тех, кто уже подписался по нему, сохраняется. */
  async setDisabled(viewer: Viewer, id: string, disabled: boolean) {
    const promo = await this.db.promoCode.findUnique({ where: { id } });
    if (!promo || promo.winback || promo.creatorId !== this.creatorOf(viewer))
      throw notFound('Промокод');
    const row = await this.db.promoCode.update({
      where: { id },
      data: { disabledAt: disabled ? (promo.disabledAt ?? new Date()) : null },
      include: withTier,
    });
    return view(row);
  }

  private creatorOf(viewer: Viewer): string {
    if (!viewer.creatorProfileId)
      throw new ApiError(HttpStatus.FORBIDDEN, 'not_a_creator');
    return viewer.creatorProfileId;
  }
}
