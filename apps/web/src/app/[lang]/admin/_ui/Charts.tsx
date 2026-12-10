'use client';

import { type ReactNode, useState } from 'react';
import type { Granularity } from '@crevo/shared';
import { fmtDate, useT } from '../../../../lib/i18n';
import c from './charts.module.css';

export const SERIES_COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)'];

/** Подпись корзины: день, неделя (с даты) или месяц. */
export function bucketLabel(date: string, g: Granularity, long = false) {
  const d = new Date(`${date}T00:00:00`);
  if (g === 'month')
    return fmtDate(d, { month: long ? 'long' : 'short', year: 'numeric' });
  return fmtDate(d, {
    day: 'numeric',
    month: long ? 'long' : 'short',
    ...(long && g === 'week' ? { year: 'numeric' } : {}),
  });
}

export function Card({
  title,
  total,
  note,
  children,
  className,
}: {
  title: string;
  total?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <figure className={`${c.card} ${className ?? ''}`}>
      <figcaption className={c.cardHead}>
        <span className={c.cardTitle}>{title}</span>
        {total !== undefined && <span className={c.cardTotal}>{total}</span>}
      </figcaption>
      {children}
      {note && <p className={c.cardNote}>{note}</p>}
    </figure>
  );
}

export type Series<P> = {
  key: string;
  label: string;
  value: (p: P) => number;
  /** Цвет; по умолчанию по порядку из палитры (один ряд: фирменный). */
  color?: string;
  /** Рисовать вниз от нуля (ушедшие подписчики). */
  negative?: boolean;
};

/**
 * Ряд по времени: столбики (несколько рядов складываются в стопку), линии или «пришли/ушли».
 * Наведение показывает все значения корзины; подписи по оси X выборочно.
 */
export function TimeChart<P extends { date: string }>({
  points,
  series,
  type = 'bars',
  granularity,
  format,
  height = 160,
}: {
  points: P[];
  series: Series<P>[];
  type?: 'bars' | 'line';
  granularity: Granularity;
  format: (n: number) => string;
  height?: number;
}) {
  const t = useT();
  const [hover, setHover] = useState<number | null>(null);
  const colorOf = (s: Series<P>, i: number) =>
    s.color ?? (series.length === 1 ? 'var(--single)' : SERIES_COLORS[i % SERIES_COLORS.length]);
  const up = series.filter((s) => !s.negative);
  const down = series.find((s) => s.negative);
  const upTotal = (p: P) =>
    type === 'line' ? Math.max(0, ...up.map((s) => s.value(p))) : up.reduce((t, s) => t + s.value(p), 0);
  const maxUp = Math.max(1, ...points.map(upTotal));
  const maxDown = down ? Math.max(0, ...points.map(down.value)) : 0;
  const range = maxUp + maxDown;
  const zeroPct = (maxUp / range) * 100;
  const tickEvery = Math.max(1, Math.ceil(points.length / 7));
  const h = hover === null ? null : points[hover];
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  const y = (v: number) => zeroPct - (v / range) * 100;

  return (
    <div className={c.root}>
      {series.length > 1 && (
        <div className={c.legend}>
          {series.map((s, i) => (
            <span key={s.key}>
              <i
                className={type === 'line' && !s.negative ? c.swLine : c.sw}
                style={{ background: s.negative ? 'var(--neg)' : colorOf(s, i) }}
              />
              {s.label}
            </span>
          ))}
        </div>
      )}
      <div className={c.plotWrap}>
        <span className={c.max}>{format(maxUp)}</span>
        <div
          className={c.plot}
          style={{ height }}
          onMouseLeave={() => setHover(null)}
          role="img"
          aria-label={series.map((s) => s.label).join(', ')}
        >
          {[0.5, 0].map((f) => (
            <div key={f} className={c.grid} style={{ top: `${zeroPct * f}%` }} />
          ))}
          {down && <div className={c.grid} style={{ top: `${zeroPct}%`, background: 'var(--line-strong)' }} />}
          {points.map((p, i) => (
            <div
              key={p.date}
              className={hover === i ? c.colOn : c.col}
              onMouseEnter={() => setHover(i)}
            >
              {type === 'bars' && (
                <div className={c.stack} style={{ bottom: `${100 - zeroPct}%` }}>
                  {up.map((s, si) => {
                    const v = s.value(p);
                    return v > 0 ? (
                      <div
                        key={s.key}
                        className={c.seg}
                        style={{
                          height: `${(v / range) * height}px`,
                          background: colorOf(s, si),
                        }}
                      />
                    ) : null;
                  })}
                </div>
              )}
              {down && down.value(p) > 0 && (
                <div
                  className={c.negBar}
                  style={{ top: `${zeroPct}%`, height: `${(down.value(p) / range) * 100}%` }}
                />
              )}
            </div>
          ))}
          {type === 'line' && (
            <svg className={c.svg} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
              {up.map((s, si) => (
                <path
                  key={s.key}
                  stroke={colorOf(s, si)}
                  d={points
                    .map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(s.value(p))}`)
                    .join(' ')}
                />
              ))}
            </svg>
          )}
          {h && hover !== null && (
            <>
              {type === 'line' && (
                <>
                  <div className={c.cross} style={{ left: `${x(hover)}%` }} />
                  {up.map((s, si) => (
                    <div
                      key={s.key}
                      className={c.dot}
                      style={{
                        left: `${x(hover)}%`,
                        top: `${y(s.value(h))}%`,
                        background: colorOf(s, si),
                      }}
                    />
                  ))}
                </>
              )}
              <div
                className={c.tip}
                style={{ left: `${Math.min(Math.max(x(hover), 12), 88)}%` }}
              >
                <b>
                  {granularity === 'week' ? t('Неделя с {0}', bucketLabel(h.date, granularity, true)) : bucketLabel(h.date, granularity, true)}
                </b>
                {series.map((s, si) => (
                  <span key={s.key}>
                    <i
                      className={c.sw}
                      style={{ background: s.negative ? 'var(--neg)' : colorOf(s, si) }}
                    />
                    {s.label}: {format(s.value(h))}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className={c.ticks}>
        {points.map((p, i) => (
          <span key={p.date}>
            {(points.length - 1 - i) % tickEvery === 0 ? bucketLabel(p.date, granularity) : ''}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Горизонтальные полосы с долей: устройства, регионы, причины отказов. */
export function BarList({
  rows,
  format,
  showShare = true,
  empty,
}: {
  rows: { key: string; label: ReactNode; value: number; note?: ReactNode }[];
  format: (n: number) => string;
  showShare?: boolean;
  empty?: string;
}) {
  const total = rows.reduce((t, r) => t + r.value, 0);
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0 || total === 0)
    return <p className={c.cardNote}>{empty}</p>;
  return (
    <div className={`${c.root} ${c.bars}`}>
      {rows.map((r) => (
        <div key={r.key} className={c.barRow}>
          <span className={c.barLabel}>{r.label}</span>
          <div className={c.barTrack}>
            <div className={c.barFill} style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
          <span className={c.barValue}>
            {format(r.value)}
            {showShare && <small>{Math.round((r.value / total) * 100)}%</small>}
            {r.note && <small>{r.note}</small>}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Воронка: сколько дошло до шага, доля от первого шага и от предыдущего. */
export function Funnel({
  steps,
  format,
}: {
  steps: { key: string; label: string; value: number }[];
  format: (n: number) => string;
}) {
  const t = useT();
  const first = steps[0]?.value || 0;
  return (
    <div className={`${c.root} ${c.bars}`}>
      {steps.map((s, i) => {
        const prev = i ? steps[i - 1].value : s.value;
        return (
          <div key={s.key} className={c.barRow}>
            <span className={c.barLabel}>{s.label}</span>
            <div className={c.barTrack}>
              <div
                className={c.barFill}
                style={{ width: `${first ? (s.value / first) * 100 : 0}%` }}
              />
            </div>
            <span className={c.barValue}>
              {format(s.value)}
              <small>{first ? `${Math.round((s.value / first) * 100)}%` : '—'}</small>
              {i > 0 && (
                <small title={t('от предыдущего шага')}>
                  {prev ? t('↳ {0}%', Math.round((s.value / prev) * 100)) : '—'}
                </small>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Ступень последовательной шкалы 0..7 для доли 0..1. */
const step = (f: number) => (f <= 0 ? 0 : Math.min(7, 1 + Math.floor(f * 6.999)));

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

/** Когда смотрят: дни недели по строкам, часы по столбцам. */
export function Heatmap({
  cells,
  format,
}: {
  cells: { weekday: number; hour: number; views: number }[];
  format: (n: number) => string;
}) {
  const t = useT();
  const grid = new Map(cells.map((x) => [`${x.weekday}-${x.hour}`, x.views]));
  const max = Math.max(1, ...cells.map((x) => x.views));
  return (
    <div className={c.root}>
      <div className={c.heat}>
        <span />
        {Array.from({ length: 24 }, (_, hr) => (
          <span key={hr}>{hr % 3 === 0 ? hr : ''}</span>
        ))}
        {WEEKDAYS.map((wd, d) => (
          <div key={wd} style={{ display: 'contents' }}>
            <span>{t(wd)}</span>
            {Array.from({ length: 24 }, (_, hr) => {
              const v = grid.get(`${d}-${hr}`) ?? 0;
              return (
                <div
                  key={hr}
                  title={t('{0}, {1}:00–{1}:59 — {2}', t(wd), hr, format(v))}
                  style={{ background: `var(--q${step(v / max)})` }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className={c.heatLegend}>
        {t('меньше')}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((q) => (
          <i key={q} style={{ background: `var(--q${q})` }} />
        ))}
        {t('больше')}
      </div>
    </div>
  );
}

/** Удержание по когортам: доля подписчиков, плативших через N месяцев после первой оплаты. */
export function CohortTable({
  rows,
  format,
}: {
  rows: { month: string; size: number; retention: number[] }[];
  format: (n: number) => string;
}) {
  const t = useT();
  const width = Math.max(1, ...rows.map((r) => r.retention.length));
  return (
    <div className={c.root} style={{ overflowX: 'auto' }}>
      <table className={c.cohort}>
        <thead>
          <tr>
            <th>{t('Месяц первой оплаты')}</th>
            <th>{t('Подписчиков')}</th>
            {Array.from({ length: width }, (_, k) => (
              <th key={k}>{t('Мес. {0}', k)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.month}>
              <td>{fmtDate(new Date(`${r.month}-01T00:00:00`), { month: 'long', year: 'numeric' })}</td>
              <td>{format(r.size)}</td>
              {Array.from({ length: width }, (_, k) => {
                const v = r.retention[k];
                if (v === undefined) return <td key={k} />;
                // Последняя ячейка строки - текущий месяц: он ещё идёт, часть подписок продлится позже.
                if (k > 0 && k === r.retention.length - 1)
                  return (
                    <td key={k} className={c.partial} title={t('Месяц ещё идёт: часть подписок продлится позже')}>
                      {Math.round(v * 100)}%…
                    </td>
                  );
                const q = step(v);
                return (
                  <td
                    key={k}
                    className={q >= 4 ? c.light : undefined}
                    style={{ background: `var(--q${q})` }}
                  >
                    {Math.round(v * 100)}%
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Плитка показателя с изменением к прошлому периоду. */
export function Tile({
  label,
  value,
  cur,
  prev,
  note,
  lowerIsBetter = false,
  main = false,
}: {
  label: string;
  value: string;
  cur?: number;
  prev?: number;
  note?: ReactNode;
  lowerIsBetter?: boolean;
  main?: boolean;
}) {
  const t = useT();
  const delta =
    cur === undefined || prev === undefined || prev === 0
      ? null
      : Math.round(((cur - prev) / prev) * 100);
  const good = delta !== null && (lowerIsBetter ? delta < 0 : delta > 0);
  const bad = delta !== null && (lowerIsBetter ? delta > 0 : delta < 0);
  return (
    <div className={main ? c.tileMain : c.tile}>
      <span>{label}</span>
      <strong title={value}>{value}</strong>
      {note && <small>{note}</small>}
      {cur !== undefined && (
        <small className={good ? c.good : bad ? c.bad : undefined}>
          {delta === null
            ? prev === 0 && cur > 0
              ? t('новое: в прошлом периоде 0')
              : t('без изменений')
            : t('{0}{1}% к прошлому периоду', delta > 0 ? '▲ +' : delta < 0 ? '▼ ' : '', delta)}
        </small>
      )}
    </div>
  );
}

export const chartCss = c;
