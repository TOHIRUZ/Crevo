// Аналитика всей платформы для админки: деньги, подписки, аудитория, контент, устройства, география.
// Всё считается из журналов, которые уже есть: LedgerEntry (деньги), Payment, SubscriptionEvent,
// WatchProgress, ActivityDay (заходы по дням и устройствам). Дни и часы по Ташкенту.
import { Inject, Injectable } from '@nestjs/common';
import {
  CLIENT_PLATFORMS,
  type ClientPlatformName,
  type CohortRow,
  type DeviceRow,
  type FunnelStep,
  type GeoRow,
  type PlatformAnalytics,
  type PlatformKpis,
  type PlatformSeriesPoint,
  type PlatformSnapshot,
  type TopCreatorRow,
  type TopPostRow,
} from '@crevo/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type Range,
  TZ,
  bucketOf,
  buckets,
  dateCol,
  dayKey,
  previousRange,
} from './range.js';

type Num = bigint | number | { toString(): string } | null;
const n = (v: Num | undefined) => (v === null || v === undefined ? 0 : Number(v));

/** Местное время строки в Ташкенте (колонки timestamp хранят UTC). */
const local = (col: string) => `(${col} AT TIME ZONE 'UTC' AT TIME ZONE '${TZ}')`;

type BucketRow = { b: string } & Record<string, Num>;

const SERIES_FIELDS = [
  'gmvTiyin',
  'feeTiyin',
  'subscriptionTiyin',
  'donationTiyin',
  'postSaleTiyin',
  'failedPayments',
  'newUsers',
  'newCreators',
  'newSubscriptions',
  'churnedSubscriptions',
  'activeUsers',
  'views',
  'completions',
  'watchSec',
] as const satisfies readonly (keyof PlatformSeriesPoint)[];

@Injectable()
export class AdminAnalyticsService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  /** Raw SQL с параметрами $1..$n. Тексты запросов наши, значения передаются параметрами. */
  private q<T>(sql: string, ...params: unknown[]): Promise<T[]> {
    return this.db.$queryRawUnsafe<T[]>(sql, ...params);
  }

  async overview(r: Range, now = new Date()): Promise<PlatformAnalytics> {
    const prev = previousRange(r);
    const [
      cur,
      before,
      snapshot,
      revenueByProvider,
      failedReasons,
      funnel,
      cohorts,
      devices,
      geo,
      heatmap,
      topCreators,
      topPosts,
      promo,
      trials,
      donations,
      postSales,
      media,
    ] = await Promise.all([
      this.collect(r),
      this.collect(prev),
      this.snapshot(now),
      this.revenueByProvider(r),
      this.failedReasons(r),
      this.funnel(r),
      this.cohorts(r),
      this.devices(r),
      this.geo(r),
      this.heatmap(r),
      this.creators(r, 20),
      this.posts(r, 20),
      this.promo(r, now),
      this.trials(r, now),
      this.donations(r),
      this.postSales(r),
      this.media(r),
    ]);
    return {
      from: r.from,
      to: r.to,
      days: r.days,
      granularity: r.granularity,
      prevFrom: prev.from,
      prevTo: prev.to,
      generatedAt: now.toISOString(),
      kpis: cur.kpis,
      previous: before.kpis,
      snapshot,
      series: cur.series,
      revenueByProvider,
      failedReasons,
      funnel,
      cohorts,
      devices,
      geo,
      heatmap,
      topCreators,
      topPosts,
      promo,
      trials,
      donations,
      postSales,
      media,
    };
  }

  // ---------- Ряды по дням/неделям/месяцам и итоги периода ----------

  async collect(r: Range) {
    const g = r.granularity;
    const b = (col: string) =>
      `to_char(date_trunc($3, ${local(col)}), 'YYYY-MM-DD')`;
    const args = [r.start, r.end, g] as const;
    const fromD = dateCol(r.from);
    const toD = dateCol(r.to);

    const [
      money,
      failed,
      users,
      creators,
      subs,
      active,
      views,
      completions,
      totals,
      activeTotal,
    ] = await Promise.all([
      this.q<BucketRow>(
        `SELECT ${b('l."createdAt"')} AS b,
           SUM(l."grossTiyin") AS "gmvTiyin", SUM(l."feeTiyin") AS "feeTiyin",
           SUM(l."grossTiyin") FILTER (WHERE p."kind" IN ('initial','renewal')) AS "subscriptionTiyin",
           SUM(l."grossTiyin") FILTER (WHERE p."kind" = 'donation') AS "donationTiyin",
           SUM(l."grossTiyin") FILTER (WHERE p."kind" IN ('post_purchase','course_purchase','message_purchase')) AS "postSaleTiyin",
           SUM(l."amountTiyin") AS "creatorNetTiyin", COUNT(*) AS "successfulPayments"
         FROM "LedgerEntry" l JOIN "Payment" p ON p."id" = l."paymentId"
         WHERE l."kind" = 'earning' AND l."createdAt" >= $1 AND l."createdAt" < $2
         GROUP BY 1`,
        ...args,
      ),
      this.q<BucketRow>(
        `SELECT ${b('"createdAt"')} AS b, COUNT(*) AS "failedPayments"
         FROM "Payment" WHERE "status" = 'failed' AND "createdAt" >= $1 AND "createdAt" < $2 GROUP BY 1`,
        ...args,
      ),
      this.q<BucketRow>(
        `SELECT ${b('"createdAt"')} AS b, COUNT(*) AS "newUsers"
         FROM "User" WHERE "createdAt" >= $1 AND "createdAt" < $2 GROUP BY 1`,
        ...args,
      ),
      this.q<BucketRow>(
        `SELECT ${b('"createdAt"')} AS b, COUNT(*) AS "newCreators"
         FROM "CreatorProfile" WHERE "createdAt" >= $1 AND "createdAt" < $2 GROUP BY 1`,
        ...args,
      ),
      this.q<BucketRow>(
        `SELECT ${b('"at"')} AS b,
           COUNT(*) FILTER (WHERE "kind" = 'started') AS "newSubscriptions",
           COUNT(*) FILTER (WHERE "kind" = 'ended') AS "churnedSubscriptions"
         FROM "SubscriptionEvent" WHERE "at" >= $1 AND "at" < $2 GROUP BY 1`,
        ...args,
      ),
      this.q<BucketRow>(
        `SELECT to_char(date_trunc($3, "day"), 'YYYY-MM-DD') AS b,
           COUNT(DISTINCT "userId") AS "activeUsers", SUM("watchedSec") AS "watchSec"
         FROM "ActivityDay" WHERE "day" >= $1 AND "day" <= $2 GROUP BY 1`,
        fromD,
        toD,
        g,
      ),
      // Просмотры: зритель впервые открыл пост. Автор на своих постах не считается.
      this.q<BucketRow>(
        `SELECT ${b('w."createdAt"')} AS b, COUNT(*) AS "views"
         FROM "WatchProgress" w JOIN "Post" p ON p."id" = w."postId"
           JOIN "CreatorProfile" c ON c."id" = p."creatorId"
         WHERE w."createdAt" >= $1 AND w."createdAt" < $2 AND w."userId" <> c."userId" GROUP BY 1`,
        ...args,
      ),
      this.q<BucketRow>(
        `SELECT ${b('w."completedAt"')} AS b, COUNT(*) AS "completions"
         FROM "WatchProgress" w JOIN "Post" p ON p."id" = w."postId"
           JOIN "CreatorProfile" c ON c."id" = p."creatorId"
         WHERE w."completedAt" >= $1 AND w."completedAt" < $2 AND w."userId" <> c."userId" GROUP BY 1`,
        ...args,
      ),
      this.q<Record<string, Num>>(
        `SELECT
           (SELECT COUNT(DISTINCT p."subscriberId") FROM "LedgerEntry" l JOIN "Payment" p ON p."id" = l."paymentId"
              WHERE l."kind" = 'earning' AND l."createdAt" >= $1 AND l."createdAt" < $2) AS "payers",
           (SELECT COUNT(*) FROM "Subscription" WHERE "trialStartedAt" >= $1 AND "trialStartedAt" < $2) AS "trialsStarted",
           (SELECT COUNT(*) FROM "Subscription" WHERE "trialConvertedAt" >= $1 AND "trialConvertedAt" < $2) AS "trialsConverted",
           (SELECT COUNT(*) FROM "Post" WHERE NOT "draft" AND "publishedAt" >= $1 AND "publishedAt" < $2 AND "publishedAt" <= now()) AS "postsPublished",
           (SELECT COUNT(*) FROM "Comment" WHERE "createdAt" >= $1 AND "createdAt" < $2) AS "comments",
           (SELECT COUNT(*) FROM "PostReaction" WHERE "value" = 'like' AND "createdAt" >= $1 AND "createdAt" < $2) AS "likes",
           (SELECT COUNT(*) FROM "Report" WHERE "createdAt" >= $1 AND "createdAt" < $2) AS "reports",
           (SELECT COALESCE(SUM("amountTiyin"), 0) FROM "Payout" WHERE "status" = 'paid' AND "paidAt" >= $1 AND "paidAt" < $2) AS "payoutsPaidTiyin"`,
        r.start,
        r.end,
      ),
      this.q<{ n: Num }>(
        `SELECT COUNT(DISTINCT "userId") AS n FROM "ActivityDay" WHERE "day" >= $1 AND "day" <= $2`,
        fromD,
        toD,
      ),
    ]);

    const series = new Map<string, PlatformSeriesPoint>();
    for (const date of buckets(r)) {
      const p = { date } as PlatformSeriesPoint;
      for (const f of SERIES_FIELDS) p[f] = 0;
      series.set(date, p);
    }
    let creatorNet = 0;
    let successful = 0;
    for (const rows of [
      money,
      failed,
      users,
      creators,
      subs,
      active,
      views,
      completions,
    ]) {
      for (const row of rows) {
        // Корзина недели/месяца может начинаться раньше периода: относим её к первой.
        const p = series.get(row.b) ?? series.get(bucketOf(r.from, r.granularity));
        if (!p) continue;
        for (const f of SERIES_FIELDS) if (f in row) p[f] += n(row[f]);
        if ('creatorNetTiyin' in row) {
          creatorNet += n(row.creatorNetTiyin);
          successful += n(row.successfulPayments);
        }
      }
    }
    const list = [...series.values()];
    const sum = (f: (typeof SERIES_FIELDS)[number]) =>
      list.reduce((t, p) => t + p[f], 0);
    const t = totals[0] ?? {};
    const kpis: PlatformKpis = {
      gmvTiyin: sum('gmvTiyin'),
      feeTiyin: sum('feeTiyin'),
      creatorNetTiyin: creatorNet,
      subscriptionTiyin: sum('subscriptionTiyin'),
      donationTiyin: sum('donationTiyin'),
      postSaleTiyin: sum('postSaleTiyin'),
      successfulPayments: successful,
      failedPayments: sum('failedPayments'),
      payers: n(t.payers),
      newUsers: sum('newUsers'),
      newCreators: sum('newCreators'),
      newSubscriptions: sum('newSubscriptions'),
      churnedSubscriptions: sum('churnedSubscriptions'),
      trialsStarted: n(t.trialsStarted),
      trialsConverted: n(t.trialsConverted),
      activeUsers: n(activeTotal[0]?.n),
      views: sum('views'),
      completions: sum('completions'),
      watchSec: Math.round(sum('watchSec')),
      postsPublished: n(t.postsPublished),
      comments: n(t.comments),
      likes: n(t.likes),
      reports: n(t.reports),
      payoutsPaidTiyin: n(t.payoutsPaidTiyin),
    };
    for (const p of list) p.watchSec = Math.round(p.watchSec);
    return { series: list, kpis };
  }

  // ---------- Состояние на сейчас ----------

  async snapshot(now: Date): Promise<PlatformSnapshot> {
    const today = dayKey(now);
    const [row] = await this.q<Record<string, Num>>(
      `SELECT
         (SELECT COALESCE(SUM(CASE WHEN s."promoPaymentsLeft" > 0 AND pc."percentOff" IS NOT NULL
             THEN GREATEST(100, ROUND(t."priceMonthlyTiyin" * (100 - pc."percentOff") / 10000.0) * 100)
             ELSE t."priceMonthlyTiyin" END), 0)
            FROM "Subscription" s JOIN "Tier" t ON t."id" = s."tierId"
            LEFT JOIN "PromoCode" pc ON pc."id" = s."promoCodeId"
            WHERE s."status" = 'active' AND (s."trialEndsAt" IS NULL OR s."trialEndsAt" <= $1)) AS "mrrTiyin",
         (SELECT COUNT(DISTINCT s."subscriberId") FROM "Subscription" s
            WHERE s."status" = 'active' AND (s."trialEndsAt" IS NULL OR s."trialEndsAt" <= $1)) AS "payingSubscribers",
         (SELECT COUNT(*) FROM "Subscription" WHERE "status" <> 'expired' AND "currentPeriodEnd" > $1) AS "activeSubscriptions",
         (SELECT COUNT(*) FROM "Subscription" WHERE "status" <> 'expired' AND "trialEndsAt" > $1) AS "inTrial",
         (SELECT COUNT(*) FROM "Subscription" WHERE "status" = 'past_due') AS "pastDue",
         (SELECT COUNT(*) FROM "Subscription" WHERE "status" = 'canceled' AND "currentPeriodEnd" > $1) AS "cancelingAtPeriodEnd",
         (SELECT COUNT(*) FROM "User" WHERE "deletedAt" IS NULL) AS "totalUsers",
         (SELECT COUNT(*) FROM "CreatorProfile" WHERE "deletedAt" IS NULL) AS "totalCreators",
         (SELECT COUNT(DISTINCT "creatorId") FROM "Subscription" WHERE "status" <> 'expired' AND "currentPeriodEnd" > $1) AS "earningCreators",
         (SELECT COUNT(*) FROM "User" WHERE "blockedAt" IS NOT NULL AND "deletedAt" IS NULL) AS "blockedUsers",
         (SELECT COALESCE(SUM("amountTiyin"), 0) FROM "LedgerEntry") AS "creatorBalancesTiyin",
         (SELECT COALESCE(SUM("amountTiyin"), 0) FROM "Payout" WHERE "status" IN ('requested','processing')) AS "pendingPayoutsTiyin",
         (SELECT COUNT(*) FROM "Payout" WHERE "status" IN ('requested','processing')) AS "pendingPayouts",
         (SELECT COUNT(*) FROM "Report" WHERE "status" = 'open') AS "openReports",
         (SELECT COUNT(DISTINCT "userId") FROM "ActivityDay" WHERE "day" = $2) AS "dau",
         (SELECT COUNT(DISTINCT "userId") FROM "ActivityDay" WHERE "day" > $2::date - 7) AS "wau",
         (SELECT COUNT(DISTINCT "userId") FROM "ActivityDay" WHERE "day" > $2::date - 30) AS "mau"`,
      now,
      dateCol(today),
    );
    const mrr = n(row.mrrTiyin);
    const paying = n(row.payingSubscribers);
    return {
      mrrTiyin: mrr,
      arpuTiyin: paying ? Math.round(mrr / paying) : 0,
      activeSubscriptions: n(row.activeSubscriptions),
      payingSubscribers: paying,
      inTrial: n(row.inTrial),
      pastDue: n(row.pastDue),
      cancelingAtPeriodEnd: n(row.cancelingAtPeriodEnd),
      totalUsers: n(row.totalUsers),
      totalCreators: n(row.totalCreators),
      earningCreators: n(row.earningCreators),
      blockedUsers: n(row.blockedUsers),
      creatorBalancesTiyin: n(row.creatorBalancesTiyin),
      pendingPayoutsTiyin: n(row.pendingPayoutsTiyin),
      pendingPayouts: n(row.pendingPayouts),
      openReports: n(row.openReports),
      dau: n(row.dau),
      wau: n(row.wau),
      mau: n(row.mau),
    };
  }

  // ---------- Деньги ----------

  async revenueByProvider(r: Range) {
    const rows = await this.q<{ provider: string | null; tiyin: Num; count: Num }>(
      `SELECT p."provider"::text AS provider, SUM(l."grossTiyin") AS tiyin, COUNT(*) AS count
       FROM "LedgerEntry" l JOIN "Payment" p ON p."id" = l."paymentId"
       WHERE l."kind" = 'earning' AND l."createdAt" >= $1 AND l."createdAt" < $2
       GROUP BY 1 ORDER BY 2 DESC`,
      r.start,
      r.end,
    );
    return rows.map((x) => ({
      provider: x.provider ?? 'test',
      tiyin: n(x.tiyin),
      count: n(x.count),
    }));
  }

  async failedReasons(r: Range) {
    const rows = await this.q<{ error: string | null; count: Num }>(
      `SELECT "error", COUNT(*) AS count FROM "Payment"
       WHERE "status" = 'failed' AND "createdAt" >= $1 AND "createdAt" < $2
       GROUP BY 1 ORDER BY 2 DESC LIMIT 10`,
      r.start,
      r.end,
    );
    return rows.map((x) => ({ error: x.error ?? 'unknown', count: n(x.count) }));
  }

  // ---------- Воронка и удержание ----------

  /** Что сделали пользователи, зарегистрированные в периоде (на сегодня). */
  async funnel(r: Range): Promise<FunnelStep[]> {
    const [row] = await this.q<Record<string, Num>>(
      `SELECT COUNT(*) AS registered,
         COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "PaymentMethod" m WHERE m."userId" = u."id" AND m."verified")) AS card,
         COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Subscription" s WHERE s."subscriberId" = u."id")) AS subscribed,
         COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Payment" p WHERE p."subscriberId" = u."id" AND p."status" = 'succeeded')) AS paid,
         COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "Payment" p WHERE p."subscriberId" = u."id" AND p."status" = 'succeeded' AND p."kind" = 'renewal')) AS renewed
       FROM "User" u WHERE u."createdAt" >= $1 AND u."createdAt" < $2`,
      r.start,
      r.end,
    );
    return (['registered', 'card', 'subscribed', 'paid', 'renewed'] as const).map(
      (key) => ({ key, users: n(row?.[key]) }),
    );
  }

  /**
   * Удержание подписчиков по месяцам: когорта = месяц первой оплаты подписки на платформе,
   * месяц k = доля когорты, которая платила за подписку через k месяцев. Последние 12 когорт до конца периода.
   */
  async cohorts(r: Range): Promise<CohortRow[]> {
    const lastMonth = `${r.to.slice(0, 7)}-01`;
    const rows = await this.q<{ cohort: string; k: Num; users: Num }>(
      `WITH pay AS (
         SELECT "subscriberId" AS u, date_trunc('month', ${local('"createdAt"')})::date AS m
         FROM "Payment" WHERE "status" = 'succeeded' AND "kind" IN ('initial','renewal')
         GROUP BY 1, 2),
       first AS (SELECT u, MIN(m) AS c FROM pay GROUP BY u)
       SELECT to_char(f.c, 'YYYY-MM') AS cohort,
         ((EXTRACT(YEAR FROM p.m) - EXTRACT(YEAR FROM f.c)) * 12 + EXTRACT(MONTH FROM p.m) - EXTRACT(MONTH FROM f.c))::int AS k,
         COUNT(*) AS users
       FROM pay p JOIN first f USING (u)
       WHERE f.c >= ($1::date - interval '11 months') AND f.c <= $1::date AND p.m <= $1::date
       GROUP BY 1, 2 ORDER BY 1, 2`,
      lastMonth,
    );
    const byCohort = new Map<string, Map<number, number>>();
    for (const x of rows) {
      const m = byCohort.get(x.cohort) ?? new Map<number, number>();
      m.set(n(x.k), n(x.users));
      byCohort.set(x.cohort, m);
    }
    return [...byCohort.entries()].map(([month, ks]) => {
      const size = ks.get(0) ?? 0;
      const [y, mo] = month.split('-').map(Number);
      const [ly, lm] = lastMonth.split('-').map(Number);
      const age = (ly - y) * 12 + (lm - mo);
      const retention: number[] = [];
      for (let k = 0; k <= age; k++)
        retention.push(size ? (ks.get(k) ?? 0) / size : 0);
      return { month, size, retention };
    });
  }

  // ---------- Устройства и география ----------

  async devices(r: Range): Promise<DeviceRow[]> {
    const [act, signups] = await Promise.all([
      this.q<{ client: string; users: Num; views: Num; watch: Num }>(
        `SELECT "client"::text AS client, COUNT(DISTINCT "userId") AS users, SUM("views") AS views, SUM("watchedSec") AS watch
         FROM "ActivityDay" WHERE "day" >= $1 AND "day" <= $2 GROUP BY 1`,
        dateCol(r.from),
        dateCol(r.to),
      ),
      this.q<{ client: string | null; n: Num }>(
        `SELECT "signupClient"::text AS client, COUNT(*) AS n FROM "User"
         WHERE "createdAt" >= $1 AND "createdAt" < $2 GROUP BY 1`,
        r.start,
        r.end,
      ),
    ]);
    const rows = new Map<ClientPlatformName, DeviceRow>(
      CLIENT_PLATFORMS.map((client) => [
        client,
        { client, activeUsers: 0, signups: 0, views: 0, watchSec: 0 },
      ]),
    );
    for (const a of act) {
      const d = rows.get(a.client as ClientPlatformName);
      if (!d) continue;
      d.activeUsers = n(a.users);
      d.views = n(a.views);
      d.watchSec = Math.round(n(a.watch));
    }
    // Зарегистрированные до появления учёта платформы попадают в «не определено».
    for (const s of signups)
      rows.get((s.client ?? 'other') as ClientPlatformName)!.signups += n(s.n);
    return [...rows.values()];
  }

  async geo(r: Range, limit = 30): Promise<GeoRow[]> {
    const [act, signups] = await Promise.all([
      this.q<{ country: string | null; region: string | null; users: Num }>(
        `SELECT "country", "region", COUNT(DISTINCT "userId") AS users
         FROM "ActivityDay" WHERE "day" >= $1 AND "day" <= $2 GROUP BY 1, 2`,
        dateCol(r.from),
        dateCol(r.to),
      ),
      this.q<{ country: string | null; region: string | null; n: Num }>(
        `SELECT "signupCountry" AS country, "signupRegion" AS region, COUNT(*) AS n FROM "User"
         WHERE "createdAt" >= $1 AND "createdAt" < $2 GROUP BY 1, 2`,
        r.start,
        r.end,
      ),
    ]);
    const key = (c: string | null, reg: string | null) => `${c ?? ''}|${reg ?? ''}`;
    const rows = new Map<string, GeoRow>();
    const get = (country: string | null, region: string | null) => {
      const k = key(country, region);
      let row = rows.get(k);
      if (!row) {
        row = { country, region, activeUsers: 0, signups: 0 };
        rows.set(k, row);
      }
      return row;
    };
    for (const a of act) get(a.country, a.region).activeUsers += n(a.users);
    for (const s of signups) get(s.country, s.region).signups += n(s.n);
    return [...rows.values()]
      .sort((a, b) => b.activeUsers - a.activeUsers || b.signups - a.signups)
      .slice(0, limit);
  }

  /** Когда смотрят: просмотры по дню недели и часу (Ташкент). */
  async heatmap(r: Range) {
    const rows = await this.q<{ wd: Num; h: Num; views: Num }>(
      `SELECT (EXTRACT(ISODOW FROM ${local('"createdAt"')}) - 1)::int AS wd,
         EXTRACT(HOUR FROM ${local('"createdAt"')})::int AS h, COUNT(*) AS views
       FROM "WatchProgress" WHERE "createdAt" >= $1 AND "createdAt" < $2 GROUP BY 1, 2`,
      r.start,
      r.end,
    );
    return rows.map((x) => ({ weekday: n(x.wd), hour: n(x.h), views: n(x.views) }));
  }

  // ---------- Авторы и посты ----------

  /** Авторы с показателями за период, по обороту. limit = null: все (для CSV). */
  async creators(r: Range, limit: number | null) {
    const rows = await this.q<Record<string, Num> & { id: string; handle: string; displayName: string; email: string }>(
      `WITH money AS (
         SELECT "creatorId", SUM("grossTiyin") AS gmv, SUM("feeTiyin") AS fee FROM "LedgerEntry"
         WHERE "kind" = 'earning' AND "createdAt" >= $1 AND "createdAt" < $2 GROUP BY 1),
       ev AS (
         SELECT "creatorId", COUNT(*) FILTER (WHERE "kind" = 'started') AS started,
           COUNT(*) FILTER (WHERE "kind" = 'ended') AS ended FROM "SubscriptionEvent"
         WHERE "at" >= $1 AND "at" < $2 GROUP BY 1),
       subs AS (
         SELECT "creatorId", COUNT(*) AS active FROM "Subscription"
         WHERE "status" <> 'expired' AND "currentPeriodEnd" > now() GROUP BY 1),
       v AS (
         SELECT p."creatorId", COUNT(*) AS views FROM "WatchProgress" w JOIN "Post" p ON p."id" = w."postId"
         WHERE w."createdAt" >= $1 AND w."createdAt" < $2 GROUP BY 1),
       posts AS (
         SELECT "creatorId", COUNT(*) AS published FROM "Post"
         WHERE NOT "draft" AND "publishedAt" >= $1 AND "publishedAt" < $2 AND "publishedAt" <= now() GROUP BY 1)
       SELECT c."id", c."handle", c."displayName", u."email",
         COALESCE(money.gmv, 0) AS gmv, COALESCE(money.fee, 0) AS fee,
         COALESCE(ev.started, 0) AS started, COALESCE(ev.ended, 0) AS ended,
         COALESCE(subs.active, 0) AS active, COALESCE(v.views, 0) AS views,
         COALESCE(posts.published, 0) AS published
       FROM "CreatorProfile" c JOIN "User" u ON u."id" = c."userId"
         LEFT JOIN money ON money."creatorId" = c."id" LEFT JOIN ev ON ev."creatorId" = c."id"
         LEFT JOIN subs ON subs."creatorId" = c."id" LEFT JOIN v ON v."creatorId" = c."id"
         LEFT JOIN posts ON posts."creatorId" = c."id"
       WHERE c."deletedAt" IS NULL
       ORDER BY gmv DESC, active DESC, views DESC, c."createdAt" DESC
       ${limit ? `LIMIT ${Number(limit)}` : ''}`,
      r.start,
      r.end,
    );
    return rows.map(
      (x): TopCreatorRow & { email: string } => ({
        id: x.id,
        handle: x.handle,
        displayName: x.displayName,
        email: x.email,
        gmvTiyin: n(x.gmv),
        feeTiyin: n(x.fee),
        newSubscriptions: n(x.started),
        churnedSubscriptions: n(x.ended),
        activeSubscriptions: n(x.active),
        views: n(x.views),
        postsPublished: n(x.published),
      }),
    );
  }

  async posts(r: Range, limit: number): Promise<TopPostRow[]> {
    const rows = await this.q<Record<string, Num> & { id: string; title: string; handle: string; name: string }>(
      `WITH v AS (
         SELECT w."postId", COUNT(*) AS views, COUNT(w."completedAt") AS completions, SUM(w."watchedSec") AS watch
         FROM "WatchProgress" w WHERE w."createdAt" >= $1 AND w."createdAt" < $2 GROUP BY 1
         ORDER BY 2 DESC LIMIT $3)
       SELECT p."id", p."title", c."handle", c."displayName" AS name, v.views, v.completions, v.watch,
         (SELECT COUNT(*) FROM "PostReaction" x WHERE x."postId" = p."id" AND x."value" = 'like') AS likes,
         (SELECT COUNT(*) FROM "Comment" x WHERE x."postId" = p."id") AS comments,
         (SELECT COALESCE(SUM(y."amountTiyin"), 0) FROM "Payment" y WHERE y."postId" = p."id" AND y."status" = 'succeeded'
            AND y."createdAt" >= $1 AND y."createdAt" < $2) AS sales
       FROM v JOIN "Post" p ON p."id" = v."postId" JOIN "CreatorProfile" c ON c."id" = p."creatorId"
       ORDER BY v.views DESC, p."publishedAt" DESC`,
      r.start,
      r.end,
      limit,
    );
    return rows.map((x) => ({
      id: x.id,
      title: x.title,
      creatorHandle: x.handle,
      creatorName: x.name,
      views: n(x.views),
      completions: n(x.completions),
      watchSec: Math.round(n(x.watch)),
      likes: n(x.likes),
      comments: n(x.comments),
      salesTiyin: n(x.sales),
    }));
  }

  // ---------- Промокоды, пробные, донаты, покупки постов, видео ----------

  async promo(r: Range, now: Date) {
    const [[row], top] = await Promise.all([
      this.q<Record<string, Num>>(
        `SELECT
           (SELECT COUNT(*) FROM "PromoRedemption" WHERE "createdAt" >= $1 AND "createdAt" < $2) AS redemptions,
           (SELECT COALESCE(SUM(GREATEST(t."priceMonthlyTiyin" - p."amountTiyin", 0)), 0)
              FROM "Payment" p JOIN "Tier" t ON t."id" = p."tierId"
              WHERE p."promoCodeId" IS NOT NULL AND p."status" = 'succeeded' AND p."createdAt" >= $1 AND p."createdAt" < $2) AS discount,
           (SELECT COUNT(*) FROM "PromoCode" WHERE "disabledAt" IS NULL AND ("expiresAt" IS NULL OR "expiresAt" > $3)
              AND ("maxRedemptions" IS NULL OR "redeemedCount" < "maxRedemptions")) AS active`,
        r.start,
        r.end,
        now,
      ),
      this.q<{ code: string; handle: string; pct: Num; red: Num; revenue: Num }>(
        `SELECT pc."code", c."handle", pc."percentOff" AS pct,
           (SELECT COUNT(*) FROM "PromoRedemption" x WHERE x."promoCodeId" = pc."id" AND x."createdAt" >= $1 AND x."createdAt" < $2) AS red,
           (SELECT COALESCE(SUM(p."amountTiyin"), 0) FROM "Payment" p WHERE p."promoCodeId" = pc."id" AND p."status" = 'succeeded'
              AND p."createdAt" >= $1 AND p."createdAt" < $2) AS revenue
         FROM "PromoCode" pc JOIN "CreatorProfile" c ON c."id" = pc."creatorId"
         ORDER BY red DESC, revenue DESC LIMIT 10`,
        r.start,
        r.end,
      ),
    ]);
    return {
      redemptions: n(row?.redemptions),
      discountTiyin: n(row?.discount),
      activeCodes: n(row?.active),
      top: top
        .filter((x) => n(x.red) > 0 || n(x.revenue) > 0)
        .map((x) => ({
          code: x.code,
          creatorHandle: x.handle,
          percentOff: n(x.pct),
          redemptions: n(x.red),
          revenueTiyin: n(x.revenue),
        })),
    };
  }

  async trials(r: Range, now: Date) {
    const [row] = await this.q<Record<string, Num>>(
      `SELECT
         COUNT(*) FILTER (WHERE "trialStartedAt" >= $1 AND "trialStartedAt" < $2) AS started,
         COUNT(*) FILTER (WHERE "trialConvertedAt" >= $1 AND "trialConvertedAt" < $2) AS converted,
         COUNT(*) FILTER (WHERE ("trialConvertedAt" >= $1 AND "trialConvertedAt" < $2)
           OR ("trialConvertedAt" IS NULL AND "trialEndsAt" >= $1 AND "trialEndsAt" < LEAST($2, $3))) AS ended,
         COUNT(*) FILTER (WHERE "status" <> 'expired' AND "trialEndsAt" > $3) AS active
       FROM "Subscription" WHERE "trialStartedAt" IS NOT NULL`,
      r.start,
      r.end,
      now,
    );
    return {
      started: n(row?.started),
      converted: n(row?.converted),
      ended: n(row?.ended),
      active: n(row?.active),
    };
  }

  async donations(r: Range) {
    const [row] = await this.q<Record<string, Num>>(
      `SELECT COUNT(*) AS count, COALESCE(SUM("amountTiyin"), 0) AS sum, COUNT(DISTINCT "subscriberId") AS donors
       FROM "Payment" WHERE "kind" = 'donation' AND "status" = 'succeeded' AND "createdAt" >= $1 AND "createdAt" < $2`,
      r.start,
      r.end,
    );
    const count = n(row?.count);
    const sum = n(row?.sum);
    return {
      count,
      sumTiyin: sum,
      donors: n(row?.donors),
      avgTiyin: count ? Math.round(sum / count) : 0,
    };
  }

  async postSales(r: Range) {
    const [[row], top] = await Promise.all([
      this.q<Record<string, Num>>(
        `SELECT COUNT(*) AS count, COALESCE(SUM("amountTiyin"), 0) AS sum, COUNT(DISTINCT "subscriberId") AS buyers
         FROM "Payment" WHERE "kind" = 'post_purchase' AND "status" = 'succeeded' AND "createdAt" >= $1 AND "createdAt" < $2`,
        r.start,
        r.end,
      ),
      this.q<{ id: string; title: string; handle: string; count: Num; sum: Num }>(
        `SELECT p."id", p."title", c."handle", COUNT(*) AS count, SUM(y."amountTiyin") AS sum
         FROM "Payment" y JOIN "Post" p ON p."id" = y."postId" JOIN "CreatorProfile" c ON c."id" = p."creatorId"
         WHERE y."kind" = 'post_purchase' AND y."status" = 'succeeded' AND y."createdAt" >= $1 AND y."createdAt" < $2
         GROUP BY 1, 2, 3 ORDER BY sum DESC LIMIT 10`,
        r.start,
        r.end,
      ),
    ]);
    return {
      count: n(row?.count),
      sumTiyin: n(row?.sum),
      buyers: n(row?.buyers),
      top: top.map((x) => ({
        id: x.id,
        title: x.title,
        creatorHandle: x.handle,
        count: n(x.count),
        sumTiyin: n(x.sum),
      })),
    };
  }

  async media(r: Range) {
    const [row] = await this.q<Record<string, Num>>(
      `SELECT
         COUNT(*) FILTER (WHERE "kind" = 'video' AND "createdAt" >= $1 AND "createdAt" < $2) AS videos,
         COALESCE(SUM("durationSec") FILTER (WHERE "kind" = 'video' AND "createdAt" >= $1 AND "createdAt" < $2), 0) AS sec,
         COALESCE(SUM("durationSec") FILTER (WHERE "kind" = 'video'), 0) AS total,
         COALESCE(SUM("sizeBytes"), 0) AS bytes
       FROM "Media" WHERE "status" = 'ready'`,
      r.start,
      r.end,
    );
    const hours = (s: Num | undefined) => Math.round((n(s) / 3600) * 10) / 10;
    return {
      videosUploaded: n(row?.videos),
      videoHours: hours(row?.sec),
      totalVideoHours: hours(row?.total),
      storageGb: Math.round((n(row?.bytes) / 1e9) * 100) / 100,
    };
  }

  // ---------- Выгрузки для CSV ----------

  async paymentsExport(r: Range) {
    return this.q<Record<string, unknown>>(
      `SELECT p."createdAt", p."id", u."email" AS subscriber, c."handle" AS creator, p."kind"::text AS kind,
         p."provider"::text AS provider, p."status"::text AS status, p."amountTiyin", l."feeTiyin",
         p."error", pc."code" AS promo
       FROM "Payment" p JOIN "User" u ON u."id" = p."subscriberId"
         JOIN "CreatorProfile" c ON c."id" = p."creatorId"
         LEFT JOIN "LedgerEntry" l ON l."paymentId" = p."id"
         LEFT JOIN "PromoCode" pc ON pc."id" = p."promoCodeId"
       WHERE p."createdAt" >= $1 AND p."createdAt" < $2 ORDER BY p."createdAt" DESC LIMIT 100000`,
      r.start,
      r.end,
    );
  }

  async usersExport(r: Range) {
    return this.q<Record<string, unknown>>(
      `SELECT u."createdAt", u."id", u."email", u."displayName", u."role"::text AS role,
         u."signupClient"::text AS "signupClient", u."signupCountry", u."signupRegion", u."lastSeenAt",
         u."blockedAt", u."deletedAt",
         (SELECT COALESCE(SUM(p."amountTiyin"), 0) FROM "Payment" p WHERE p."subscriberId" = u."id" AND p."status" = 'succeeded') AS "paidTiyin"
       FROM "User" u WHERE u."createdAt" >= $1 AND u."createdAt" < $2 ORDER BY u."createdAt" DESC LIMIT 100000`,
      r.start,
      r.end,
    );
  }
}
