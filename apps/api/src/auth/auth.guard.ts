import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Viewer } from '../domain/access.js';
import { ApiError } from '../common/errors.js';
import { ActivityService } from '../activity/activity.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { RequestWithViewer } from './viewer.js';

const unauthorized = () =>
  new ApiError(HttpStatus.UNAUTHORIZED, 'unauthorized');

abstract class BaseAuthGuard implements CanActivate {
  constructor(
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(ActivityService) private readonly activity: ActivityService,
  ) {}

  protected abstract readonly required: boolean;

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestWithViewer>();
    const [scheme, token] = (req.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) {
      if (this.required) throw unauthorized();
      req.viewer = null;
      return true;
    }
    let userId: string;
    try {
      ({ sub: userId } = await this.jwt.verifyAsync<{ sub: string }>(token));
    } catch {
      // Битый или просроченный токен: на открытых маршрутах тоже 401, чтобы клиент обновил вход.
      throw unauthorized();
    }
    const viewer = await this.loadViewer(userId);
    if (!viewer) throw unauthorized();
    req.viewer = viewer;
    // Для аналитики: кто сегодня заходил и с какого устройства. Запрос не ждёт записи.
    void this.activity.touch(viewer.userId, req);
    return true;
  }

  /** Роль читаем из БД на каждый запрос: она меняется (стал автором, заблокирован). */
  private async loadViewer(userId: string): Promise<Viewer | null> {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        deletedAt: true,
        blockedAt: true,
        creatorProfile: { select: { id: true } },
      },
    });
    // Удалённый аккаунт: старые токены больше не действуют.
    if (!user || user.deletedAt) return null;
    // Заблокирован админом: отдельный код, чтобы клиент показал понятный текст.
    if (user.blockedAt)
      throw new ApiError(HttpStatus.FORBIDDEN, 'account_blocked');
    return {
      userId: user.id,
      role: user.role,
      creatorProfileId: user.creatorProfile?.id ?? null,
    };
  }
}

/** Маршрут только для вошедших. */
@Injectable()
export class AuthGuard extends BaseAuthGuard {
  protected readonly required = true;
}

/** Вход не обязателен: гость получит viewer = null. */
@Injectable()
export class OptionalAuthGuard extends BaseAuthGuard {
  protected readonly required = false;
}
