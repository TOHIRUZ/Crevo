// Привязка карт: номер уходит провайдеру, у нас остаются токен и маска.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type { AddCardInput, CardProvider } from '@crevo/shared';
import { ApiError, conflict, notFound } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaymentGateways, toApiError } from './payment-gateways.service.js';

/** Не больше стольких попыток привязки в час: защита от перебора карт и рассылки SMS. */
export const MAX_CARD_ATTEMPTS_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;

const publicFields = {
  id: true,
  provider: true,
  cardMask: true,
  phoneMask: true,
  verified: true,
  createdAt: true,
} as const;

type Parsed = { provider: CardProvider; number: string; expire: string };

@Injectable()
export class PaymentMethodsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PaymentGateways) private readonly gateways: PaymentGateways,
  ) {}

  /** Шаг 1: создаём токен у провайдера, он отправляет SMS с кодом. */
  async add(userId: string, input: AddCardInput, now = new Date()) {
    const card = input as Parsed;
    const recent = await this.db.paymentMethod.count({
      where: { userId, createdAt: { gte: new Date(now.getTime() - HOUR_MS) } },
    });
    if (recent >= MAX_CARD_ATTEMPTS_PER_HOUR)
      throw new ApiError(
        HttpStatus.TOO_MANY_REQUESTS,
        'too_many_attempts',
        'Слишком много попыток привязать карту. Попробуйте через час.',
      );

    const gw = this.gateways.get(card.provider);
    const binding = await gw
      .createCard({ number: card.number, expire: card.expire })
      .catch((err: unknown) => {
        throw toApiError(err);
      });
    return this.db.paymentMethod.create({
      data: {
        userId,
        provider: card.provider,
        token: binding.token,
        phoneMask: binding.phoneMask,
      },
      select: publicFields,
    });
  }

  async resend(userId: string, id: string) {
    const pm = await this.own(userId, id);
    if (pm.verified) throw conflict('already_verified');
    const binding = await this.gateways
      .get(pm.provider as CardProvider)
      .resendCode(pm.token)
      .catch((err: unknown) => {
        throw toApiError(err);
      });
    return this.db.paymentMethod.update({
      where: { id: pm.id },
      data: { phoneMask: binding.phoneMask ?? pm.phoneMask },
      select: publicFields,
    });
  }

  /** Шаг 2: код из SMS. После этого картой можно платить. */
  async verify(userId: string, id: string, code: string) {
    const pm = await this.own(userId, id);
    if (pm.verified) throw conflict('already_verified');
    const card = await this.gateways
      .get(pm.provider as CardProvider)
      .verifyCard(pm.token, code)
      .catch((err: unknown) => {
        throw toApiError(err);
      });
    return this.db.paymentMethod.update({
      where: { id: pm.id },
      data: { verified: true, cardMask: card.cardMask },
      select: publicFields,
    });
  }

  list(userId: string) {
    return this.db.paymentMethod.findMany({
      where: { userId, verified: true, removedAt: null },
      select: publicFields,
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Удаление карты. Подписки, которые платили этой картой, продолжат действовать до конца периода,
   * а продление не пройдёт, пока подписчик не выберет другую карту.
   */
  async remove(userId: string, id: string) {
    const pm = await this.own(userId, id);
    await this.gateways
      .get(pm.provider as CardProvider)
      .removeCard(pm.token)
      .catch(() => undefined); // токен у провайдера мог уже истечь: карту у себя всё равно отключаем
    await this.db.paymentMethod.update({
      where: { id: pm.id },
      data: { removedAt: new Date() },
    });
    return { ok: true };
  }

  /** Карта пользователя, годная для оплаты. */
  async usable(userId: string, id: string) {
    const pm = await this.db.paymentMethod.findUnique({ where: { id } });
    if (!pm || pm.userId !== userId || pm.removedAt) throw notFound('Карта');
    if (!pm.verified) throw conflict('card_not_verified');
    return pm;
  }

  private async own(userId: string, id: string) {
    const pm = await this.db.paymentMethod.findUnique({ where: { id } });
    if (!pm || pm.userId !== userId || pm.removedAt) throw notFound('Карта');
    return pm;
  }
}
