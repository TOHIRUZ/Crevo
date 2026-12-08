import { intlLocale } from '../../../../lib/i18n';
import type { PayoutStatus } from '@crevo/shared';
import e from './earnings.module.css';

export const payoutStatusLabels: Record<PayoutStatus, string> = {
  requested: 'На проверке',
  processing: 'Отправляется',
  paid: 'Выплачено',
  failed: 'Не прошла',
  rejected: 'Отклонена',
  canceled: 'Отменена',
};

export const payoutStatusClass = (s: PayoutStatus) =>
  s === 'paid'
    ? e.paid
    : s === 'failed' || s === 'rejected'
      ? e.bad
      : s === 'canceled'
        ? e.status
        : e.wait;

export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString(intlLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

/** 2026-12 -> «декабрь 2026 г.» */
export const monthLabel = (ym: string) =>
  new Intl.DateTimeFormat(intlLocale(), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${ym}-01T00:00:00Z`));

/** «150 000» или «150000,50» -> тийины; null, если не число. */
export function parseSum(input: string): number | null {
  const v = input.replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}
