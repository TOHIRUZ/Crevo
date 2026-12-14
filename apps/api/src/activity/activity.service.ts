// Активность пользователей по дням и устройствам (DAU/WAU/MAU, устройства, география, время просмотра).
import { Inject, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { type ClientPlatform, requestClient } from './client.js';
import { GeoService } from './geo.service.js';

const TZ_OFFSET_MS = 5 * 60 * 60 * 1000;

/** День по Ташкенту как дата для колонки DATE (полночь UTC этого дня). */
export function tashkentDay(now = new Date()) {
  const d = new Date(now.getTime() + TZ_OFFSET_MS);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Сколько ключей «уже отмечен сегодня» держим в памяти, чтобы не писать в БД на каждый запрос. */
const SEEN_LIMIT = 50_000;

@Injectable()
export class ActivityService {
  private seen = new Set<string>();

  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(GeoService) private readonly geo: GeoService,
  ) {}

  /**
   * Отметить, что пользователь сегодня заходил с этой платформы. Пишем в БД один раз в день
   * на (пользователь, платформа) на процесс; ошибки не мешают запросу.
   */
  async touch(userId: string, req: Request, now = new Date()) {
    const client = requestClient(req);
    const day = tashkentDay(now);
    const key = `${day.toISOString().slice(0, 10)}|${userId}|${client}`;
    if (this.seen.has(key)) return;
    if (this.seen.size >= SEEN_LIMIT) this.seen = new Set();
    this.seen.add(key);
    const geo = this.geo.lookup(req);
    try {
      await this.db.$transaction([
        this.db.activityDay.createMany({
          data: [{ day, userId, client, ...geo }],
          skipDuplicates: true,
        }),
        this.db.user.update({
          where: { id: userId },
          data: { lastSeenAt: now },
        }),
      ]);
    } catch {
      this.seen.delete(key);
    }
  }

  /** Просмотр за день: +1 открытый пост и/или секунды видео. */
  async addWatch(
    userId: string,
    client: ClientPlatform,
    req: Request,
    add: { views?: number; watchedSec?: number },
    now = new Date(),
  ) {
    const views = add.views ?? 0;
    const watchedSec = add.watchedSec ?? 0;
    if (!views && !watchedSec) return;
    const day = tashkentDay(now);
    await this.db.activityDay.upsert({
      where: { day_userId_client: { day, userId, client } },
      create: { day, userId, client, ...this.geo.lookup(req), views, watchedSec },
      update: {
        views: { increment: views },
        watchedSec: { increment: watchedSec },
      },
    });
  }

  /** Страна, регион и платформа при регистрации. */
  signupInfo(req: Request) {
    const geo = this.geo.lookup(req);
    return {
      signupClient: requestClient(req),
      signupCountry: geo.country,
      signupRegion: geo.region,
    };
  }
}
