'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ANALYTICS_PERIODS,
  type AnalyticsDay,
  type AnalyticsPeriod,
  type AnalyticsTotals,
  type CreatorAnalytics,
} from '@crevo/shared';
import { api, errorText, formatSum } from '../../../../lib/api';
import { intlLocale, useT, fmtDate } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import s from '../studio.module.css';
import a from './analytics.module.css';

const num = (n: number) => new Intl.NumberFormat(intlLocale()).format(n);
const dayLabel = (date: string, long = false) =>
  fmtDate(new Date(`${date}T00:00:00`), {
    day: 'numeric',
    month: long ? 'long' : 'short',
  });

/** Кабинет автора: просмотры, досмотры, подписчики и доход по дням. */
export function Analytics() {
  const t = useT();
  const { me, error: meError } = useMe('/studio/analytics');
  const [days, setDays] = useState<AnalyticsPeriod>(30);
  const [data, setData] = useState<CreatorAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isCreator = Boolean(me?.creatorProfile);

  useEffect(() => {
    if (!isCreator) return;
    let cancelled = false;
    api<CreatorAnalytics>(`/creators/me/analytics?days=${days}`, {
      auth: true,
    })
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setError(null);
      })
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [isCreator, days]);

  if (meError) return <div className={f.error}>{errorText(meError)}</div>;
  if (!me) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile) {
    return (
      <div className={s.empty}>
        <strong>{t('Аналитика доступна авторам')}</strong>
        <span>
          {t(
            'Создайте страницу автора и публикуйте посты: здесь появятся просмотры, подписчики и доход.',
          )}
        </span>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу автора')}
        </Link>
      </div>
    );
  }

  const totals = data?.totals;
  const prev = data?.previous;
  const completionRate =
    totals && totals.views > 0
      ? Math.round((totals.completions / totals.views) * 100)
      : null;

  return (
    <>
      <div className={a.head}>
        <div>
          <h1 className={f.title}>{t('Аналитика')}</h1>
          <p className={f.lead}>
            {t(
              'Как смотрят ваши посты, сколько подписчиков пришло и ушло и сколько вы заработали. Дни считаются по времени Ташкента.',
            )}
          </p>
        </div>
        <div className={a.periods} role="group" aria-label={t('Период')}>
          {ANALYTICS_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              className={p === days ? a.periodOn : a.period}
              aria-pressed={p === days}
              onClick={() => setDays(p)}
            >
              {t('{0} дней', p)}
            </button>
          ))}
        </div>
      </div>

      {error && <div className={f.error}>{error}</div>}
      {!data || !totals || !prev ? (
        !error && <p className={f.muted}>{t('Загрузка…')}</p>
      ) : (
        <>
          <div className={a.tiles}>
            <Tile
              label={t('Доход')}
              value={formatSum(totals.incomeTiyin)}
              delta={delta(totals, prev, 'incomeTiyin')}
              main
            />
            <Tile
              label={t('Просмотры')}
              value={num(totals.views)}
              delta={delta(totals, prev, 'views')}
            />
            <Tile
              label={t('Досмотры')}
              value={num(totals.completions)}
              note={
                completionRate === null
                  ? undefined
                  : t('{0}% от просмотров', completionRate)
              }
              delta={delta(totals, prev, 'completions')}
            />
            <Tile
              label={t('Новые подписчики')}
              value={num(totals.newSubscribers)}
              delta={delta(totals, prev, 'newSubscribers')}
            />
            <Tile
              label={t('Ушли')}
              value={num(totals.lostSubscribers)}
              delta={delta(totals, prev, 'lostSubscribers')}
              lowerIsBetter
            />
          </div>
          <p className={a.active}>
            {t('Сейчас активных подписчиков: {0}', num(data.activeSubscribers))}
          </p>

          <div className={a.charts}>
            <BarChart
              title={t('Просмотры')}
              daily={data.daily}
              up={(d) => d.views}
              format={num}
            />
            <BarChart
              title={t('Досмотры')}
              daily={data.daily}
              up={(d) => d.completions}
              format={num}
            />
            <BarChart
              title={t('Подписчики')}
              daily={data.daily}
              up={(d) => d.newSubscribers}
              down={(d) => d.lostSubscribers}
              upLabel={t('Пришли')}
              downLabel={t('Ушли')}
              format={num}
            />
            <BarChart
              title={t('Доход')}
              daily={data.daily}
              up={(d) => d.incomeTiyin}
              format={formatSum}
            />
          </div>

          <section className={a.panel}>
            <h2 className={a.panelTitle}>{t('Популярные посты за период')}</h2>
            {data.topPosts.length === 0 ? (
              <p className={f.muted}>
                {t('За этот период посты ещё никто не открывал.')}
              </p>
            ) : (
              <table className={a.table}>
                <thead>
                  <tr>
                    <th>{t('Пост')}</th>
                    <th>{t('Просмотры')}</th>
                    <th>{t('Досмотры')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topPosts.map((p) => (
                    <tr key={p.postId}>
                      <td>
                        <Link href={`/p/${p.postId}`}>{p.title}</Link>
                      </td>
                      <td>{num(p.views)}</td>
                      <td>{num(p.completions)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <details className={a.panel}>
            <summary className={a.panelTitle}>{t('Таблица по дням')}</summary>
            <table className={a.table}>
              <thead>
                <tr>
                  <th>{t('День')}</th>
                  <th>{t('Просмотры')}</th>
                  <th>{t('Досмотры')}</th>
                  <th>{t('Пришли')}</th>
                  <th>{t('Ушли')}</th>
                  <th>{t('Доход')}</th>
                </tr>
              </thead>
              <tbody>
                {[...data.daily].reverse().map((d) => (
                  <tr key={d.date}>
                    <td>{dayLabel(d.date, true)}</td>
                    <td>{num(d.views)}</td>
                    <td>{num(d.completions)}</td>
                    <td>{num(d.newSubscribers)}</td>
                    <td>{num(d.lostSubscribers)}</td>
                    <td>{formatSum(d.incomeTiyin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </>
  );
}

/** Изменение к предыдущему периоду в процентах; null, если сравнивать не с чем. */
function delta(
  cur: AnalyticsTotals,
  prev: AnalyticsTotals,
  key: keyof AnalyticsTotals,
) {
  if (prev[key] === 0) return null;
  return Math.round(((cur[key] - prev[key]) / prev[key]) * 100);
}

function Tile({
  label,
  value,
  note,
  delta,
  lowerIsBetter = false,
  main = false,
}: {
  label: string;
  value: string;
  note?: string;
  delta: number | null;
  lowerIsBetter?: boolean;
  main?: boolean;
}) {
  const t = useT();
  const good = delta !== null && (lowerIsBetter ? delta < 0 : delta > 0);
  const bad = delta !== null && (lowerIsBetter ? delta > 0 : delta < 0);
  return (
    <div className={main ? a.tileMain : a.tile}>
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
      <small className={good ? a.good : bad ? a.bad : undefined}>
        {delta === null
          ? t('Не с чем сравнить')
          : t(
              '{0}{1}% к прошлому периоду',
              delta > 0 ? '▲ +' : delta < 0 ? '▼ ' : '',
              delta,
            )}
      </small>
    </div>
  );
}

/** Столбики по дням. Если задан down, ушедшие рисуются вниз от нуля вторым цветом. */
function BarChart({
  title,
  daily,
  up,
  down,
  upLabel,
  downLabel,
  format,
}: {
  title: string;
  daily: AnalyticsDay[];
  up: (d: AnalyticsDay) => number;
  down?: (d: AnalyticsDay) => number;
  upLabel?: string;
  downLabel?: string;
  format: (n: number) => string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const maxUp = Math.max(1, ...daily.map(up));
  const maxDown = down ? Math.max(0, ...daily.map(down)) : 0;
  const range = maxUp + maxDown;
  const zero = (maxUp / range) * 100; // положение нуля, % сверху
  const total = daily.reduce((n, d) => n + up(d), 0);
  const h = hover === null ? null : daily[hover];
  const tickEvery = Math.ceil(daily.length / 6);

  return (
    <figure className={a.chart}>
      <figcaption className={a.chartHead}>
        <span>{title}</span>
        {down ? (
          <span className={a.legend}>
            <i className={a.swUp} />
            {upLabel}
            <i className={a.swDown} />
            {downLabel}
          </span>
        ) : (
          <strong>{format(total)}</strong>
        )}
      </figcaption>
      <div className={a.plot} onMouseLeave={() => setHover(null)}>
        <div className={a.zero} style={{ top: `${zero}%` }} />
        {daily.map((d, i) => {
          const u = up(d);
          const w = down ? down(d) : 0;
          return (
            <div
              key={d.date}
              className={hover === i ? a.colOn : a.col}
              onMouseEnter={() => setHover(i)}
            >
              {u > 0 && (
                <div
                  className={a.barUp}
                  style={{
                    bottom: `${100 - zero}%`,
                    height: `${(u / range) * 100}%`,
                  }}
                />
              )}
              {w > 0 && (
                <div
                  className={a.barDown}
                  style={{ top: `${zero}%`, height: `${(w / range) * 100}%` }}
                />
              )}
            </div>
          );
        })}
        {h && hover !== null && (
          <div
            className={a.tip}
            style={{
              left: `${((hover + 0.5) / daily.length) * 100}%`,
            }}
          >
            <b>{dayLabel(h.date, true)}</b>
            {down ? (
              <>
                <span>
                  <i className={a.swUp} />
                  {upLabel}: {format(up(h))}
                </span>
                <span>
                  <i className={a.swDown} />
                  {downLabel}: {format(down(h))}
                </span>
              </>
            ) : (
              <span>{format(up(h))}</span>
            )}
          </div>
        )}
      </div>
      <div className={a.ticks}>
        {daily.map((d, i) => (
          <span key={d.date}>
            {(daily.length - 1 - i) % tickEvery === 0 ? dayLabel(d.date) : ''}
          </span>
        ))}
      </div>
    </figure>
  );
}
