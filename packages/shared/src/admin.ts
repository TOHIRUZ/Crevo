import { z } from 'zod';

// ---------- Платформы и жалобы ----------

export const CLIENT_PLATFORMS = [
  'web',
  'ios',
  'android',
  'tv',
  'other',
] as const;
export type ClientPlatformName = (typeof CLIENT_PLATFORMS)[number];

export const REPORT_REASONS = [
  'spam',
  'nudity',
  'violence',
  'hate',
  'fraud',
  'copyright',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Подписи причин жалоб (русский текст = ключ перевода). */
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Спам или реклама',
  nudity: 'Откровенный контент',
  violence: 'Насилие или угрозы',
  hate: 'Оскорбления или вражда',
  fraud: 'Мошенничество',
  copyright: 'Нарушение авторских прав',
  other: 'Другое',
};

export const createReportSchema = z
  .object({
    postId: z.string().min(1).optional(),
    commentId: z.string().min(1).optional(),
    creatorId: z.string().min(1).optional(),
    /** Личное сообщение, которое получил жалующийся. */
    messageId: z.string().min(1).optional(),
    reason: z.enum(REPORT_REASONS),
    details: z.string().trim().max(1000).default(''),
  })
  .refine(
    (r) =>
      [r.postId, r.commentId, r.creatorId, r.messageId].filter(Boolean)
        .length === 1,
    { message: 'Укажите что-то одно: пост, комментарий, автора или сообщение' },
  );
export type CreateReportInput = z.infer<typeof createReportSchema>;

export const REPORT_ACTIONS = [
  'dismiss',
  'hide_post',
  'delete_comment',
  'delete_message',
  'block_user',
] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];

export const resolveReportSchema = z.object({
  action: z.enum(REPORT_ACTIONS),
  note: z.string().trim().max(500).optional(),
});
export type ResolveReportInput = z.infer<typeof resolveReportSchema>;

export const moderationReasonSchema = z.object({
  reason: z.string().trim().min(1).max(500),
});
export type ModerationReasonInput = z.infer<typeof moderationReasonSchema>;

// ---------- Аналитика платформы ----------

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Диапазон дат по Ташкенту включительно. Без дат: последние 30 дней. */
export const adminRangeSchema = z
  .object({ from: isoDay.optional(), to: isoDay.optional() })
  .refine((r) => !r.from || !r.to || r.from <= r.to, {
    message: 'from позже to',
  });
export type AdminRangeInput = z.infer<typeof adminRangeSchema>;

/** Максимальная длина периода аналитики, дней. */
export const ADMIN_MAX_RANGE_DAYS = 731;

export type Granularity = 'day' | 'week' | 'month';

/** Показатели за период (и такие же за предыдущий период для сравнения). */
export interface PlatformKpis {
  /** Оборот: всё, что заплатили зрители (успешные платежи), тийины. */
  gmvTiyin: number;
  /** Комиссия платформы. */
  feeTiyin: number;
  /** Доход авторов после комиссии. */
  creatorNetTiyin: number;
  subscriptionTiyin: number;
  donationTiyin: number;
  postSaleTiyin: number;
  successfulPayments: number;
  failedPayments: number;
  /** Уникальные плательщики. */
  payers: number;
  newUsers: number;
  newCreators: number;
  /** Новые подписки (пришли) и ушедшие. */
  newSubscriptions: number;
  churnedSubscriptions: number;
  trialsStarted: number;
  trialsConverted: number;
  /** Уникальные пользователи, заходившие за период. */
  activeUsers: number;
  views: number;
  completions: number;
  watchSec: number;
  postsPublished: number;
  comments: number;
  likes: number;
  reports: number;
  payoutsPaidTiyin: number;
}

export interface PlatformSnapshot {
  /** Ежемесячная выручка по действующим платным подпискам (со скидками по промокодам). */
  mrrTiyin: number;
  /** Средний чек на платящего подписчика в месяц. */
  arpuTiyin: number;
  activeSubscriptions: number;
  payingSubscribers: number;
  inTrial: number;
  pastDue: number;
  cancelingAtPeriodEnd: number;
  totalUsers: number;
  totalCreators: number;
  /** Авторы хотя бы с одной действующей подпиской. */
  earningCreators: number;
  blockedUsers: number;
  /** Сколько платформа должна авторам (баланс) и сколько ждёт выплаты. */
  creatorBalancesTiyin: number;
  pendingPayoutsTiyin: number;
  pendingPayouts: number;
  openReports: number;
  /** Пользователи, заходившие сегодня, за 7 и за 30 дней. */
  dau: number;
  wau: number;
  mau: number;
}

export interface PlatformSeriesPoint {
  /** Начало корзины (день, понедельник недели или 1-е число), YYYY-MM-DD. */
  date: string;
  gmvTiyin: number;
  feeTiyin: number;
  subscriptionTiyin: number;
  donationTiyin: number;
  postSaleTiyin: number;
  failedPayments: number;
  newUsers: number;
  newCreators: number;
  newSubscriptions: number;
  churnedSubscriptions: number;
  activeUsers: number;
  views: number;
  completions: number;
  watchSec: number;
}

export interface FunnelStep {
  key: 'registered' | 'card' | 'subscribed' | 'paid' | 'renewed';
  users: number;
}

export interface CohortRow {
  /** Месяц первой оплаты подписки, YYYY-MM. */
  month: string;
  size: number;
  /** Доля (0..1) подписчиков когорты, плативших в месяц 0, 1, 2... */
  retention: number[];
}

export interface DeviceRow {
  client: ClientPlatformName;
  activeUsers: number;
  signups: number;
  views: number;
  watchSec: number;
}

export interface GeoRow {
  country: string | null;
  region: string | null;
  activeUsers: number;
  signups: number;
}

export interface TopCreatorRow {
  id: string;
  handle: string;
  displayName: string;
  gmvTiyin: number;
  feeTiyin: number;
  newSubscriptions: number;
  churnedSubscriptions: number;
  activeSubscriptions: number;
  views: number;
  postsPublished: number;
}

export interface TopPostRow {
  id: string;
  title: string;
  creatorHandle: string;
  creatorName: string;
  views: number;
  completions: number;
  watchSec: number;
  likes: number;
  comments: number;
  salesTiyin: number;
}

export interface PlatformAnalytics {
  from: string;
  to: string;
  days: number;
  granularity: Granularity;
  prevFrom: string;
  prevTo: string;
  generatedAt: string;
  kpis: PlatformKpis;
  previous: PlatformKpis;
  snapshot: PlatformSnapshot;
  series: PlatformSeriesPoint[];
  revenueByProvider: { provider: string; tiyin: number; count: number }[];
  failedReasons: { error: string; count: number }[];
  funnel: FunnelStep[];
  cohorts: CohortRow[];
  devices: DeviceRow[];
  geo: GeoRow[];
  /** Просмотры по дню недели (0 = понедельник) и часу по Ташкенту. */
  heatmap: { weekday: number; hour: number; views: number }[];
  topCreators: TopCreatorRow[];
  topPosts: TopPostRow[];
  promo: {
    redemptions: number;
    discountTiyin: number;
    activeCodes: number;
    top: {
      code: string;
      creatorHandle: string;
      percentOff: number;
      redemptions: number;
      revenueTiyin: number;
    }[];
  };
  trials: {
    started: number;
    converted: number;
    /** Пробные, закончившиеся в периоде: из них считается конверсия. */
    ended: number;
    active: number;
  };
  donations: {
    count: number;
    sumTiyin: number;
    donors: number;
    avgTiyin: number;
  };
  postSales: {
    count: number;
    sumTiyin: number;
    buyers: number;
    top: {
      id: string;
      title: string;
      creatorHandle: string;
      count: number;
      sumTiyin: number;
    }[];
  };
  /** Длина видео на платформе: сколько залито за период и всего. */
  media: {
    videosUploaded: number;
    videoHours: number;
    totalVideoHours: number;
    storageGb: number;
  };
}

export const ANALYTICS_EXPORTS = [
  'series',
  'creators',
  'posts',
  'payments',
  'users',
  'devices',
  'geo',
  'cohorts',
] as const;
export type AnalyticsExport = (typeof ANALYTICS_EXPORTS)[number];
