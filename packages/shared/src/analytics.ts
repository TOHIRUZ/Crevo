import { z } from 'zod';

/** Периоды аналитики автора, в днях. */
export const ANALYTICS_PERIODS = [7, 30, 90] as const;
export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

export const analyticsQuerySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((d): d is AnalyticsPeriod =>
      (ANALYTICS_PERIODS as readonly number[]).includes(d),
    )
    .default(30),
});

export interface AnalyticsTotals {
  /** Сколько зрителей впервые открыли посты автора (сам автор не считается). */
  views: number;
  /** Сколько из них досмотрели видео до конца. */
  completions: number;
  newSubscribers: number;
  lostSubscribers: number;
  /** Доход автора после комиссии, в тийинах. */
  incomeTiyin: number;
}

export interface AnalyticsDay extends AnalyticsTotals {
  /** День по ташкентскому времени, YYYY-MM-DD. */
  date: string;
}

export interface AnalyticsTopPost {
  postId: string;
  title: string;
  publishedAt: string | null;
  views: number;
  completions: number;
}

export interface CreatorAnalytics {
  days: AnalyticsPeriod;
  from: string;
  to: string;
  daily: AnalyticsDay[];
  totals: AnalyticsTotals;
  /** Те же показатели за предыдущий период такой же длины, для сравнения. */
  previous: AnalyticsTotals;
  activeSubscribers: number;
  topPosts: AnalyticsTopPost[];
}
