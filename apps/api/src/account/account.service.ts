import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { recordSubscriptionEvents } from '../analytics/subscription-events.js';
import { verifyPassword } from '../auth/password.js';
import { ApiError, conflict } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import { HomeworkFilesService } from '../courses/homework-files.service.js';
import { MediaService } from '../media/media.service.js';
import { PaymentMethodsService } from '../payments/payment-methods.service.js';
import { PayoutsService } from '../payouts/payouts.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Удаление аккаунта по просьбе пользователя (App Store 5.1.1(v), Google Play: удаление из приложения).
 *
 * Что происходит:
 * - подписки зрителя заканчиваются сразу и больше не продлеваются, карты отвязываются у Payme и Click;
 * - email, имя и пароль стираются, войти больше нельзя, старые токены не работают;
 * - если есть страница автора: посты и файлы удаляются, тарифы архивируются, подписки на автора
 *   заканчиваются, адрес @handle освобождается, карты для выплат отвязываются;
 * - платежи, журнал доходов и выплаты остаются (учёт), но больше не связаны с личными данными.
 *
 * ДОГАДКА: автор с невыведенными деньгами (доступными, на удержании или в заявке) удалить аккаунт
 * не может, пока не выведет их: иначе деньги автора пропадут.
 */
@Injectable()
export class AccountService {
  private readonly log = new Logger(AccountService.name);

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PaymentMethodsService)
    private readonly methods: PaymentMethodsService,
    @Inject(MediaService) private readonly media: MediaService,
    @Inject(PayoutsService) private readonly payouts: PayoutsService,
    @Inject(HomeworkFilesService)
    private readonly homeworkFiles: HomeworkFilesService,
  ) {}

  async deleteAccount(viewer: Viewer, password: string, now = new Date()) {
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: viewer.userId },
      include: { creatorProfile: true },
    });
    if (!(await verifyPassword(password, user.passwordHash))) {
      throw new ApiError(
        HttpStatus.FORBIDDEN,
        'invalid_password',
        'Неверный пароль',
      );
    }

    const profile = user.creatorProfile;
    if (profile) {
      const { balance } = await this.payouts.earnings(viewer, now);
      if (
        balance.availableTiyin + balance.pendingTiyin + balance.inPayoutTiyin >
        0
      ) {
        throw conflict('balance_not_paid_out');
      }
    }

    // Карты отвязываем у провайдера до изменений в базе: remove() сам помечает карту снятой.
    const cards = await this.db.paymentMethod.findMany({
      where: { userId: user.id, removedAt: null },
      select: { id: true },
    });
    for (const card of cards) {
      await this.methods.remove(user.id, card.id).catch((err: unknown) => {
        this.log.warn(`Карта ${card.id}: ${String(err)}`);
      });
    }

    const files = profile
      ? await this.db.media.findMany({ where: { creatorId: profile.id } })
      : [];

    // Работы учеников по курсам: личные данные, удаляем вместе с файлами.
    // Удаляем и работы учеников по курсам этого автора: курсы уходят вместе с ним.
    const homeworkWhere = {
      OR: [
        { userId: user.id },
        ...(profile
          ? [{ submission: { course: { creatorId: profile.id } } }]
          : []),
      ],
    };
    const homeworkFiles = await this.db.homeworkFile.findMany({
      where: homeworkWhere,
      select: { storageKey: true },
    });

    await this.db.$transaction(async (tx) => {
      // Личные сообщения: переписки пользователя уходят вместе с аккаунтом с обеих сторон.
      // У автора вместе с ними рассылки и платные сообщения. Платежи за них остаются.
      await tx.conversation.deleteMany({
        where: {
          OR: [
            { userId: user.id },
            ...(profile ? [{ creatorId: profile.id }] : []),
          ],
        },
      });
      await tx.messageContent.deleteMany({ where: { senderId: user.id } });

      const ended = {
        status: 'expired' as const,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: now,
        endedAt: now,
        paymentMethodId: null,
      };
      const leaving = await tx.subscription.findMany({
        where: { subscriberId: user.id, status: { not: 'expired' } },
        select: { creatorId: true, subscriberId: true },
      });
      await tx.subscription.updateMany({
        where: { subscriberId: user.id, status: { not: 'expired' } },
        data: ended,
      });
      await recordSubscriptionEvents(tx, leaving, 'ended', now);
      // Карты могли остаться, если провайдер не ответил: у себя всё равно отключаем.
      await tx.paymentMethod.updateMany({
        where: { userId: user.id, removedAt: null },
        data: { removedAt: now },
      });

      // Комментарии и оценки — личные данные: удаляем вместе с аккаунтом.
      await tx.commentLike.deleteMany({ where: { userId: user.id } });
      await tx.comment.deleteMany({ where: { authorId: user.id } });
      await tx.postReaction.deleteMany({ where: { userId: user.id } });
      await tx.watchProgress.deleteMany({ where: { userId: user.id } });
      await tx.watchLater.deleteMany({ where: { userId: user.id } });
      await tx.lessonProgress.deleteMany({ where: { userId: user.id } });
      await tx.homeworkFile.deleteMany({ where: homeworkWhere });
      await tx.homeworkSubmission.deleteMany({ where: { userId: user.id } });
      await tx.quizAttempt.deleteMany({ where: { userId: user.id } });
      await tx.pushDevice.deleteMany({ where: { userId: user.id } });

      if (profile) {
        await tx.subscription.updateMany({
          where: { creatorId: profile.id, status: { not: 'expired' } },
          data: ended,
        });
        await tx.media.deleteMany({ where: { creatorId: profile.id } });
        await tx.post.deleteMany({ where: { creatorId: profile.id } });
        await tx.course.deleteMany({ where: { creatorId: profile.id } });
        await tx.tier.updateMany({
          where: { creatorId: profile.id },
          data: { isArchived: true },
        });
        await tx.payoutCard.updateMany({
          where: { creatorId: profile.id, removedAt: null },
          data: { removedAt: now },
        });
        await tx.creatorProfile.update({
          where: { id: profile.id },
          data: {
            handle: `deleted_${profile.id}`,
            displayName: 'Удалённый автор',
            bio: '',
            avatarUrl: null,
            coverUrl: null,
            deletedAt: now,
          },
        });
      }

      await tx.user.update({
        where: { id: user.id },
        data: {
          email: `deleted+${user.id}@deleted.crevo.uz`,
          displayName: 'Удалённый аккаунт',
          // Не хеш: verifyPassword с любым паролем вернёт false.
          passwordHash: '!deleted',
          deletedAt: now,
        },
      });
    });

    // Файлы в хранилище и в Mux удаляем после коммита: их не вернуть, а ошибка здесь не должна откатить удаление.
    await this.media.purge(files);
    await this.homeworkFiles.purge(homeworkFiles);
    return { ok: true };
  }
}
