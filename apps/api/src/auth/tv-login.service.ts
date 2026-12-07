import { createHash, randomBytes, randomInt } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  TV_CODE_ALPHABET,
  TV_CODE_LENGTH,
  type TvLoginStart,
} from '@crevo/shared';
import { ApiError, notFound } from '../common/errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { publicUser } from './auth.service.js';

/** Сколько живёт код на экране ТВ. */
export const TV_CODE_TTL_SEC = 10 * 60;
/** Как часто ТВ спрашивает, подтвердили ли код. */
export const TV_POLL_INTERVAL_SEC = 3;

const hash = (deviceCode: string) =>
  createHash('sha256').update(deviceCode).digest('hex');

function randomUserCode(): string {
  let code = '';
  for (let i = 0; i < TV_CODE_LENGTH; i++)
    code += TV_CODE_ALPHABET[randomInt(TV_CODE_ALPHABET.length)];
  return code;
}

/** Сайт, где зритель вводит код. Корень crevo.uz пока не открывается, поэтому по умолчанию www. */
function webUrl(): string {
  return (process.env.PUBLIC_WEB_URL ?? 'https://www.crevo.uz').replace(
    /\/$/,
    '',
  );
}

const expired = () => new ApiError(HttpStatus.GONE, 'code_expired');

/**
 * Вход на телевизоре без клавиатуры: ТВ показывает код, зритель подтверждает его на сайте,
 * где уже вошёл. Пароль на ТВ не вводится. Схема как у OAuth device flow (RFC 8628).
 */
@Injectable()
export class TvLoginService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(JwtService) private readonly jwt: JwtService,
  ) {}

  async start(): Promise<TvLoginStart> {
    const deviceCode = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + TV_CODE_TTL_SEC * 1000);
    // Старые коды больше не нужны: подчищаем заодно, чтобы таблица не росла.
    await this.db.tvLogin.deleteMany({
      where: { expiresAt: { lt: new Date(Date.now() - 24 * 3600 * 1000) } },
    });
    // Совпадение кода почти невозможно (27^8), но unique в БД всё равно страхует: пробуем ещё раз.
    for (let attempt = 0; ; attempt++) {
      const userCode = randomUserCode();
      try {
        await this.db.tvLogin.create({
          data: { deviceCodeHash: hash(deviceCode), userCode, expiresAt },
        });
        const verifyUrl = `${webUrl()}/tv`;
        return {
          deviceCode,
          userCode,
          verifyUrl,
          verifyUrlComplete: `${verifyUrl}?code=${userCode}`,
          expiresIn: TV_CODE_TTL_SEC,
          interval: TV_POLL_INTERVAL_SEC,
        };
      } catch (err) {
        if (attempt >= 3) throw err;
      }
    }
  }

  /** Сайт: вошедший зритель подтверждает код с экрана ТВ. */
  async approve(userId: string, userCode: string) {
    const row = await this.db.tvLogin.findUnique({ where: { userCode } });
    if (!row || row.consumedAt) throw notFound('Код');
    if (row.expiresAt < new Date()) throw expired();
    if (row.userId && row.userId !== userId) throw notFound('Код');
    await this.db.tvLogin.update({
      where: { id: row.id },
      data: { userId, approvedAt: row.approvedAt ?? new Date() },
    });
    return { ok: true };
  }

  /** ТВ: подтверждён ли код. Токен выдаётся один раз. */
  async poll(deviceCode: string) {
    const row = await this.db.tvLogin.findUnique({
      where: { deviceCodeHash: hash(deviceCode) },
      include: { user: true },
    });
    if (!row) throw notFound('Код');
    if (row.consumedAt) throw expired();
    if (!row.approvedAt || !row.user) {
      if (row.expiresAt < new Date()) throw expired();
      return { status: 'pending' as const };
    }
    if (row.user.deletedAt) throw expired();
    // updateMany с условием: два одновременных опроса не получат два токена.
    const { count } = await this.db.tvLogin.updateMany({
      where: { id: row.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (count === 0) throw expired();
    return {
      status: 'approved' as const,
      token: await this.jwt.signAsync({ sub: row.user.id }),
      user: publicUser(row.user),
    };
  }
}
