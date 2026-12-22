'use client';

import type { ReactNode } from 'react';
import { fmtDate, intlLocale, useT } from '../../../../lib/i18n';
import a from './admin.module.css';
import type { Paged } from './useList';

export const num = (n: number) => new Intl.NumberFormat(intlLocale()).format(n);

export const dateTime = (d: string | Date | null | undefined) =>
  d
    ? fmtDate(d, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

export const date = (d: string | Date | null | undefined) =>
  d ? fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export function Head({
  title,
  lead,
  right,
}: {
  title: string;
  lead?: string;
  right?: ReactNode;
}) {
  return (
    <div className={a.head}>
      <div>
        <h1 className={a.title}>{title}</h1>
        {lead && <p className={a.lead}>{lead}</p>}
      </div>
      {right}
    </div>
  );
}

export function Chips<V extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: V;
  options: { value: V; label: string }[];
  onChange: (v: V) => void;
  label: string;
}) {
  const t = useT();
  return (
    <div className={a.chips} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={o.value === value ? a.chipOn : a.chip}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {t(o.label)}
        </button>
      ))}
    </div>
  );
}

export function Search({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <input
      className={a.search}
      type="search"
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Таблица списка с пустым состоянием и листалкой. */
export function ListTable<T>({
  data,
  head,
  row,
  empty,
  onPage,
}: {
  data: Paged<T> | null;
  head: ReactNode;
  row: (item: T) => ReactNode;
  empty: string;
  onPage: (p: number) => void;
}) {
  const t = useT();
  return (
    <section className={a.panel}>
      {!data ? (
        <p className={a.empty}>{t('Загрузка…')}</p>
      ) : data.items.length === 0 ? (
        <p className={a.empty}>{empty}</p>
      ) : (
        <>
          <div className={a.scroll}>
            <table className={a.table}>
              <thead>{head}</thead>
              <tbody>{data.items.map(row)}</tbody>
            </table>
          </div>
          <div className={a.pager}>
            <span>
              {t('Всего: {0}', num(data.total))}
              {data.pages > 1 && ` · ${t('страница {0} из {1}', data.page, data.pages)}`}
            </span>
            {data.pages > 1 && (
              <span className={a.actions}>
                <button
                  type="button"
                  className={a.btnGhost}
                  disabled={data.page <= 1}
                  onClick={() => onPage(data.page - 1)}
                >
                  {t('← Назад')}
                </button>
                <button
                  type="button"
                  className={a.btnGhost}
                  disabled={data.page >= data.pages}
                  onClick={() => onPage(data.page + 1)}
                >
                  {t('Дальше →')}
                </button>
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}

type Tone = 'good' | 'warn' | 'bad' | 'info' | 'none';
const toneClass: Record<Tone, string> = {
  good: a.tagGood,
  warn: a.tagWarn,
  bad: a.tagBad,
  info: a.tagInfo,
  none: a.tag,
};
export function Tag({ tone = 'none', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={toneClass[tone]}>{children}</span>;
}

export const CLIENT_LABELS: Record<string, string> = {
  web: 'Сайт',
  ios: 'iPhone / iPad',
  android: 'Android',
  tv: 'Smart TV',
  other: 'Не определено',
};

export const SUB_STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: 'Активна', tone: 'good' },
  past_due: { label: 'Просрочена', tone: 'warn' },
  canceled: { label: 'Отменена', tone: 'none' },
  expired: { label: 'Закончилась', tone: 'none' },
};

export const PAY_STATUS: Record<string, { label: string; tone: Tone }> = {
  succeeded: { label: 'Прошёл', tone: 'good' },
  pending: { label: 'В обработке', tone: 'info' },
  failed: { label: 'Не прошёл', tone: 'bad' },
};

export const PAY_KIND: Record<string, string> = {
  initial: 'Подписка',
  renewal: 'Продление',
  donation: 'Донат',
  post_purchase: 'Покупка поста',
  course_purchase: 'Покупка курса',
  message_purchase: 'Платное сообщение',
};

export const PROVIDER: Record<string, string> = {
  payme: 'Payme',
  click: 'Click',
  test: 'Тестовый',
  app_store: 'App Store',
  google_play: 'Google Play',
};

export const ROLE: Record<string, string> = {
  subscriber: 'Зритель',
  creator: 'Автор',
  admin: 'Админ',
};

/** Длительность просмотра: «3 ч 25 мин», «12 мин», «40 с». */
export function duration(sec: number, t: (s: string, ...a: (string | number)[]) => string) {
  if (sec < 60) return t('{0} с', Math.round(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  if (h === 0) return t('{0} мин', m);
  if (h >= 100) return t('{0} ч', num(h));
  return t('{0} ч {1} мин', h, m);
}
