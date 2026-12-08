// Аналитика автора: просмотры, досмотры, новые и ушедшие подписчики, доход по дням.
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import type {
  AnalyticsDay,
  AnalyticsPeriod,
  AnalyticsTotals,
  CreatorAnalytics,
} from '@crevo/shared';
import { ApiError } from '../common/errors.js';
import type { Viewer } from '../domain/access.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Дни считаем по Ташкенту (UTC+5, без перехода на летнее время). */
const TZ = 'Asia/Tashkent';
const TZ_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const dayKey = (d: Date) =>
  new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);

/** Начало ташкентского дня, в котором находится момент d. */
const dayStart = (d: Date) =>
  new Date(
    Math.floor((d.getTime() + TZ_OFFSET_MS) / DAY_MS) * DAY_MS - TZ_OFFSET_MS,
  );

type Row = { day: string; n: bigint | number };

const emptyTotals = (): AnalyticsTotals => ({
  views: 0,
  completions: 0,
  newSubscribers: 0,
  lostSubscribers: 0,
  incomeTiyin: 0,
});

@Injectable()
export class AnalyticsService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async creator(
    viewer: Viewer,
    days: AnalyticsPeriod,
    now = new Date(),
  ): Promise<CreatorAnalytics> {
    if (!viewer.creatorProfileId)
      throw new ApiError(HttpStatus.FORBIDDEN, 'not_a_creator');
    const creatorId = viewer.creatorProfileId;

    const today = dayStart(now);
    const from = new Date(today.getTime() - (days - 1) * DAY_MS);
    // Берём сразу два периода: текущий и предыдущий для сравнения.
    const since = new Date(from.getTime() - days * DAY_MS);
    const owner = viewer.userId;

    const [views, completions, started, ended, income, active, top] =
      await Promise.all([
        this.db.$queryRaw<Row[]>`
          SELECT to_char(w."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, COUNT(*) AS n
          FROM "WatchProgress" w JOIN "Post" p ON p."id" = w."postId"
          WHERE p."creatorId" = ${creatorId} AND w."userId" <> ${owner} AND w."createdAt" >= ${since}
          GROUP BY 1`,
        this.db.$queryRaw<Row[]>`
          SELECT to_char(w."completedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, COUNT(*) AS n
          FROM "WatchProgress" w JOIN "Post" p ON p."id" = w."postId"
          WHERE p."creatorId" = ${creatorId} AND w."userId" <> ${owner} AND w."completedAt" >= ${since}
          GROUP BY 1`,
        this.subEvents(creatorId, 'started', since),
        this.subEvents(creatorId, 'ended', since),
        this.db.$queryRaw<Row[]>`
          SELECT to_char("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, COALESCE(SUM("amountTiyin"), 0) AS n
          FROM "LedgerEntry"
          WHERE "creatorId" = ${creatorId} AND "kind" = 'earning' AND "createdAt" >= ${since}
          GROUP BY 1`,
        this.db.subscription.count({
          where: { creatorId, status: { not: 'expired' } },
        }),
        this.db.$queryRaw<
          {
            postId: string;
            title: string;
            publishedAt: Date | null;
            views: bigint;
            completions: bigint;
          }[]
        >`
          SELECT p."id" AS "postId", p."title", p."publishedAt",
                 COUNT(*) AS views,
                 COUNT(*) FILTER (WHERE w."completedAt" IS NOT NULL) AS completions
          FROM "WatchProgress" w JOIN "Post" p ON p."id" = w."postId"
          WHERE p."creatorId" = ${creatorId} AND w."userId" <> ${owner} AND w."createdAt" >= ${from}
          GROUP BY p."id" ORDER BY views DESC, p."publishedAt" DESC LIMIT 10`,
      ]);

    const daily = new Map<string, AnalyticsDay>();
    for (let i = 0; i < days * 2; i++) {
      const date = dayKey(new Date(since.getTime() + i * DAY_MS));
      daily.set(date, { date, ...emptyTotals() });
    }
    const put = (rows: Row[], field: keyof AnalyticsTotals) => {
      for (const r of rows) {
        const d = daily.get(r.day);
        if (d) d[field] += Number(r.n);
      }
    };
    put(views, 'views');
    put(completions, 'completions');
    put(started, 'newSubscribers');
    put(ended, 'lostSubscribers');
    put(income, 'incomeTiyin');

    const all = [...daily.values()];
    const sum = (list: AnalyticsDay[]) =>
      list.reduce((t, d) => {
        for (const k of Object.keys(t) as (keyof AnalyticsTotals)[])
          t[k] += d[k];
        return t;
      }, emptyTotals());
    const current = all.slice(days);

    return {
      days,
      from: dayKey(from),
      to: dayKey(today),
      daily: current,
      totals: sum(current),
      previous: sum(all.slice(0, days)),
      activeSubscribers: active,
      topPosts: top.map((p) => ({
        postId: p.postId,
        title: p.title,
        publishedAt: p.publishedAt?.toISOString() ?? null,
        views: Number(p.views),
        completions: Number(p.completions),
      })),
    };
  }

  private subEvents(creatorId: string, kind: 'started' | 'ended', since: Date) {
    return this.db.$queryRaw<Row[]>`
      SELECT to_char("at" AT TIME ZONE 'UTC' AT TIME ZONE ${TZ}, 'YYYY-MM-DD') AS day, COUNT(*) AS n
      FROM "SubscriptionEvent"
      WHERE "creatorId" = ${creatorId} AND "kind" = ${kind}::"SubscriptionEventKind" AND "at" >= ${since}
      GROUP BY 1`;
  }
}
