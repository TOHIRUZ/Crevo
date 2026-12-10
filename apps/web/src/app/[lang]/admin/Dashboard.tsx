'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type {
  AnalyticsExport,
  PlatformAnalytics,
  PlatformKpis,
  PlatformSeriesPoint,
} from '@crevo/shared';
import { api, ApiRequestError, errorText, formatSum, getToken } from '../../../lib/api';
import { fmtDate, intlLocale, useT } from '../../../lib/i18n';
import {
  BarList,
  Card,
  CohortTable,
  Funnel,
  Heatmap,
  TimeChart,
  Tile,
  chartCss,
} from './_ui/Charts';
import { CLIENT_LABELS, PROVIDER, duration, num } from './_ui/Parts';
import a from './_ui/admin.module.css';
import d from './dashboard.module.css';

/** «10 дек. 2026 г.» без последней точки: дальше в тексте своя точка. */
const noDot = (x: string) => x.replace(/\.$/, '');

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

/** Сегодня по Ташкенту (UTC+5), YYYY-MM-DD. */
const tashkentToday = () =>
  new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
const shift = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

type Preset = 'today' | '7' | '30' | '90' | 'month' | 'prevMonth' | 'year' | '365' | 'custom';

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'today', label: 'Сегодня' },
  { value: '7', label: '7 дней' },
  { value: '30', label: '30 дней' },
  { value: '90', label: '90 дней' },
  { value: 'month', label: 'Этот месяц' },
  { value: 'prevMonth', label: 'Прошлый месяц' },
  { value: 'year', label: 'С начала года' },
  { value: '365', label: '12 месяцев' },
  { value: 'custom', label: 'Свой период' },
];

function presetRange(p: Preset, custom: { from: string; to: string }) {
  const today = tashkentToday();
  switch (p) {
    case 'today':
      return { from: today, to: today };
    case '7':
    case '30':
    case '90':
    case '365':
      return { from: shift(today, -(Number(p) - 1)), to: today };
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'prevMonth': {
      const first = `${today.slice(0, 7)}-01`;
      const last = shift(first, -1);
      return { from: `${last.slice(0, 7)}-01`, to: last };
    }
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'custom':
      return custom;
  }
}

const EXPORTS: { value: AnalyticsExport; label: string }[] = [
  { value: 'series', label: 'Показатели по дням' },
  { value: 'creators', label: 'Авторы' },
  { value: 'posts', label: 'Посты' },
  { value: 'payments', label: 'Платежи' },
  { value: 'users', label: 'Новые пользователи' },
  { value: 'devices', label: 'Устройства' },
  { value: 'geo', label: 'География' },
  { value: 'cohorts', label: 'Когорты удержания' },
];

const SECTIONS = [
  { id: 'overview', label: 'Обзор' },
  { id: 'money', label: 'Деньги' },
  { id: 'subs', label: 'Подписчики' },
  { id: 'audience', label: 'Аудитория' },
  { id: 'content', label: 'Контент' },
  { id: 'devices', label: 'Устройства и регионы' },
  { id: 'creators', label: 'Авторы' },
  { id: 'monetization', label: 'Промокоды и донаты' },
];

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '—');

/** Сумма коротко для оси и плиток: 12,5 млн сум. */
function shortSum(tiyin: number, t: (s: string, ...a: unknown[]) => string) {
  const sum = tiyin / 100;
  const f = (v: number) => new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 }).format(v);
  if (Math.abs(sum) >= 1e9) return t('{0} млрд сум', f(sum / 1e9));
  if (Math.abs(sum) >= 1e6) return t('{0} млн сум', f(sum / 1e6));
  if (Math.abs(sum) >= 1e4) return t('{0} тыс. сум', f(sum / 1e3));
  return formatSum(tiyin);
}

const COUNTRY: Record<string, string> = {
  UZ: 'Узбекистан',
  KZ: 'Казахстан',
  KG: 'Кыргызстан',
  TJ: 'Таджикистан',
  TM: 'Туркменистан',
  RU: 'Россия',
  TR: 'Турция',
  US: 'США',
  KR: 'Южная Корея',
  AE: 'ОАЭ',
  DE: 'Германия',
  GB: 'Великобритания',
};

/** Главная админки: аналитика всей платформы за выбранный период. */
export function Dashboard() {
  const t = useT();
  const [preset, setPreset] = useState<Preset>('30');
  const [custom, setCustom] = useState(() => ({
    from: shift(tashkentToday(), -29),
    to: tashkentToday(),
  }));
  const range = presetRange(preset, custom);
  const [data, setData] = useState<PlatformAnalytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const key = `${range.from}|${range.to}`;
  const loading = loadedKey !== key;
  const [exporting, setExporting] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<PlatformAnalytics>(`/admin/analytics?from=${range.from}&to=${range.to}`, { auth: true })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch((err: unknown) => !cancelled && setError(errorText(err)))
      .finally(() => !cancelled && setLoadedKey(`${range.from}|${range.to}`));
    return () => {
      cancelled = true;
    };
  }, [range.from, range.to]);

  /** CSV скачиваем через fetch с токеном (ссылкой нельзя: нужен заголовок Authorization). */
  async function download(report: AnalyticsExport) {
    setExporting(report);
    try {
      const res = await fetch(
        `${API_URL}/admin/analytics/export/${report}?from=${range.from}&to=${range.to}`,
        { headers: { Authorization: `Bearer ${getToken() ?? ''}`, 'X-Crevo-Client': 'web' } },
      );
      if (!res.ok) throw new ApiRequestError(res.status, 'http_error', res.statusText);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `crevo-${report}-${range.from}_${range.to}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setExporting(null);
    }
  }

  const k = data?.kpis;
  const p = data?.previous;
  const s = data?.snapshot;
  const g = data?.granularity ?? 'day';
  const sum = (n: number) => shortSum(n, t);
  const dur = (n: number) => duration(n, t);
  const series = data?.series ?? [];
  const tile = (key: keyof PlatformKpis) => ({ cur: k?.[key], prev: p?.[key] });

  return (
    <div className={chartCss.root}>
      <div className={a.head}>
        <div>
          <h1 className={a.title}>{t('Аналитика платформы')}</h1>
          <p className={a.lead}>
            {data
              ? t(
                  '{0} — {1}. Сравнение с {2} — {3}. Дни по времени Ташкента, суммы в сумах.',
                  noDot(fmtDate(`${data.from}T00:00:00`, { day: 'numeric', month: 'long', year: 'numeric' })),
                  noDot(fmtDate(`${data.to}T00:00:00`, { day: 'numeric', month: 'long', year: 'numeric' })),
                  noDot(fmtDate(`${data.prevFrom}T00:00:00`, { day: 'numeric', month: 'short' })),
                  noDot(fmtDate(`${data.prevTo}T00:00:00`, { day: 'numeric', month: 'short', year: 'numeric' })),
                )
              : t('Загрузка…')}
          </p>
        </div>
        <label className={d.export}>
          <span>{t('Выгрузить CSV')}</span>
          <select
            className={a.select}
            value=""
            disabled={Boolean(exporting)}
            onChange={(e) => e.target.value && void download(e.target.value as AnalyticsExport)}
          >
            <option value="">{exporting ? t('Готовим файл…') : t('Выберите отчёт')}</option>
            {EXPORTS.map((x) => (
              <option key={x.value} value={x.value}>
                {t(x.label)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={d.filters}>
        <div className={a.chips} role="group" aria-label={t('Период')}>
          {PRESETS.map((x) => (
            <button
              key={x.value}
              type="button"
              className={x.value === preset ? a.chipOn : a.chip}
              aria-pressed={x.value === preset}
              onClick={() => {
                if (x.value === 'custom') setCustom(range);
                setPreset(x.value);
              }}
            >
              {t(x.label)}
            </button>
          ))}
        </div>
        {preset === 'custom' && (
          <span className={d.dates}>
            <input
              type="date"
              className={a.select}
              value={custom.from}
              max={custom.to}
              aria-label={t('С')}
              onChange={(e) => e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))}
            />
            —
            <input
              type="date"
              className={a.select}
              value={custom.to}
              min={custom.from}
              max={tashkentToday()}
              aria-label={t('По')}
              onChange={(e) => e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))}
            />
          </span>
        )}
        {loading && data && <span className={a.muted}>{t('Обновляем…')}</span>}
      </div>

      <nav className={d.sections} aria-label={t('Разделы')}>
        {SECTIONS.map((x) => (
          <a key={x.id} href={`#${x.id}`}>
            {t(x.label)}
          </a>
        ))}
      </nav>

      {error && <div className={a.error}>{error}</div>}
      {!data || !k || !p || !s ? (
        !error && <p className={a.muted}>{t('Загрузка…')}</p>
      ) : (
        <>
          {/* ---------- Обзор ---------- */}
          <section id="overview" className={d.section}>
            <div className={chartCss.tiles}>
              <Tile main label={t('Оборот (все оплаты)')} value={formatSum(k.gmvTiyin)} {...tile('gmvTiyin')} />
              <Tile label={t('Комиссия платформы')} value={formatSum(k.feeTiyin)} {...tile('feeTiyin')} note={t('{0} оборота', pct(k.feeTiyin, k.gmvTiyin))} />
              <Tile label={t('MRR сейчас')} value={formatSum(s.mrrTiyin)} note={t('ARPU {0} в месяц', formatSum(Math.round(s.arpuTiyin / 100) * 100))} />
              <Tile label={t('Платящие подписчики')} value={num(s.payingSubscribers)} note={t('в пробном ещё {0}', num(s.inTrial))} />
              <Tile label={t('Новые подписки')} value={num(k.newSubscriptions)} {...tile('newSubscriptions')} />
              <Tile label={t('Ушли')} value={num(k.churnedSubscriptions)} {...tile('churnedSubscriptions')} lowerIsBetter />
              <Tile label={t('Новые пользователи')} value={num(k.newUsers)} {...tile('newUsers')} note={t('из них авторов: {0}', num(k.newCreators))} />
              <Tile label={t('Активные пользователи')} value={num(k.activeUsers)} {...tile('activeUsers')} />
              <Tile label={t('Просмотры')} value={num(k.views)} {...tile('views')} note={t('досмотрели {0}', pct(k.completions, k.views))} />
              <Tile label={t('Время просмотра')} value={dur(k.watchSec)} {...tile('watchSec')} />
              <Tile label={t('Неудачные оплаты')} value={num(k.failedPayments)} {...tile('failedPayments')} lowerIsBetter note={t('успешных {0}', pct(k.successfulPayments, k.successfulPayments + k.failedPayments))} />
              <Tile label={t('Выплачено авторам')} value={formatSum(k.payoutsPaidTiyin)} {...tile('payoutsPaidTiyin')} />
            </div>

            <h2 className={a.h2}>{t('Прямо сейчас')}</h2>
            <div className={d.now}>
              <Now label={t('Сегодня заходили')} value={num(s.dau)} />
              <Now label={t('За 7 дней')} value={num(s.wau)} />
              <Now label={t('За 30 дней')} value={num(s.mau)} />
              <Now label={t('Активные подписки')} value={num(s.activeSubscriptions)} />
              <Now label={t('Просрочена оплата')} value={num(s.pastDue)} href="/admin/subscriptions?status=past_due" />
              <Now label={t('Отменят в конце периода')} value={num(s.cancelingAtPeriodEnd)} />
              <Now label={t('Пользователей всего')} value={num(s.totalUsers)} href="/admin/users" />
              <Now label={t('Авторов (с подписчиками)')} value={`${num(s.totalCreators)} (${num(s.earningCreators)})`} href="/admin/creators" />
              <Now label={t('На балансах авторов')} value={sum(s.creatorBalancesTiyin)} />
              <Now label={t('Ждут выплаты')} value={`${sum(s.pendingPayoutsTiyin)} · ${num(s.pendingPayouts)}`} href="/admin/payouts" />
              <Now label={t('Открытые жалобы')} value={num(s.openReports)} href="/admin/reports" />
              <Now label={t('Заблокировано')} value={num(s.blockedUsers)} href="/admin/users" />
            </div>
          </section>

          {/* ---------- Деньги ---------- */}
          <section id="money" className={d.section}>
            <h2 className={a.h2}>{t('Деньги')}</h2>
            <div className={d.grid2}>
              <Card title={t('Оборот по видам оплат')} total={formatSum(k.gmvTiyin)}>
                <TimeChart
                  points={series}
                  granularity={g}
                  format={sum}
                  series={[
                    { key: 'sub', label: t('Подписки'), value: (x: PlatformSeriesPoint) => x.subscriptionTiyin },
                    { key: 'don', label: t('Донаты'), value: (x: PlatformSeriesPoint) => x.donationTiyin },
                    { key: 'post', label: t('Покупки постов'), value: (x: PlatformSeriesPoint) => x.postSaleTiyin },
                  ]}
                />
              </Card>
              <Card title={t('Комиссия платформы')} total={formatSum(k.feeTiyin)}>
                <TimeChart points={series} granularity={g} format={sum} type="line" series={[{ key: 'fee', label: t('Комиссия'), value: (x: PlatformSeriesPoint) => x.feeTiyin }]} />
              </Card>
              <Card title={t('Структура оборота')} note={t('Доход авторов после комиссии: {0}', formatSum(k.creatorNetTiyin))}>
                <BarList
                  format={sum}
                  rows={[
                    { key: 'sub', label: t('Подписки'), value: k.subscriptionTiyin },
                    { key: 'don', label: t('Донаты'), value: k.donationTiyin },
                    { key: 'post', label: t('Покупки постов'), value: k.postSaleTiyin },
                  ]}
                  empty={t('За период оплат не было.')}
                />
              </Card>
              <Card title={t('Через какие платёжные системы')} note={t('Успешных оплат: {0}, плательщиков: {1}', num(k.successfulPayments), num(k.payers))}>
                <BarList
                  format={sum}
                  rows={data.revenueByProvider.map((r) => ({
                    key: r.provider,
                    label: t(PROVIDER[r.provider] ?? r.provider),
                    value: r.tiyin,
                    note: t('{0} опл.', num(r.count)),
                  }))}
                  empty={t('За период оплат не было.')}
                />
              </Card>
              <Card title={t('Неудачные оплаты')} total={num(k.failedPayments)}>
                <TimeChart points={series} granularity={g} format={num} series={[{ key: 'f', label: t('Не прошли'), value: (x: PlatformSeriesPoint) => x.failedPayments, color: 'var(--neg)' }]} height={110} />
              </Card>
              <Card title={t('Почему не прошли оплаты')}>
                <BarList
                  format={num}
                  rows={data.failedReasons.map((r) => ({ key: r.error, label: failReason(r.error, t), value: r.count }))}
                  empty={t('Неудачных оплат не было.')}
                />
              </Card>
            </div>
          </section>

          {/* ---------- Подписчики ---------- */}
          <section id="subs" className={d.section}>
            <h2 className={a.h2}>{t('Подписчики')}</h2>
            <div className={d.grid2}>
              <Card
                title={t('Пришли и ушли')}
                total={t('{0}{1} за период', k.newSubscriptions - k.churnedSubscriptions >= 0 ? '+' : '', num(k.newSubscriptions - k.churnedSubscriptions))}
              >
                <TimeChart
                  points={series}
                  granularity={g}
                  format={num}
                  series={[
                    { key: 'new', label: t('Пришли'), value: (x: PlatformSeriesPoint) => x.newSubscriptions },
                    { key: 'gone', label: t('Ушли'), value: (x: PlatformSeriesPoint) => x.churnedSubscriptions, negative: true },
                  ]}
                />
              </Card>
              <Card
                title={t('Воронка новых пользователей')}
                note={t('Зарегистрировались в выбранный период; что из этого сделали к сегодняшнему дню.')}
              >
                <Funnel
                  format={num}
                  steps={data.funnel.map((f) => ({
                    key: f.key,
                    value: f.users,
                    label: t(
                      {
                        registered: 'Зарегистрировались',
                        card: 'Привязали карту',
                        subscribed: 'Оформили подписку',
                        paid: 'Оплатили',
                        renewed: 'Продлили',
                      }[f.key],
                    ),
                  }))}
                />
              </Card>
              <Card
                title={t('Пробный период')}
                note={t('Конверсия: сколько пробных, закончившихся в периоде, перешли в оплату.')}
              >
                <div className={d.stats}>
                  <Stat label={t('Начали пробный')} value={num(data.trials.started)} />
                  <Stat label={t('Закончили')} value={num(data.trials.ended)} />
                  <Stat label={t('Оплатили после')} value={num(data.trials.converted)} />
                  <Stat label={t('Конверсия')} value={pct(data.trials.converted, data.trials.ended)} />
                  <Stat label={t('Идут сейчас')} value={num(data.trials.active)} />
                </div>
              </Card>
              <Card title={t('Отток')} note={t('Доля ушедших от активных подписок на сегодня плюс ушедших.')}>
                <div className={d.stats}>
                  <Stat label={t('Ушли за период')} value={num(k.churnedSubscriptions)} />
                  <Stat label={t('Отток')} value={pct(k.churnedSubscriptions, s.activeSubscriptions + k.churnedSubscriptions)} />
                  <Stat label={t('Просрочена оплата')} value={num(s.pastDue)} />
                  <Stat label={t('Отменят в конце периода')} value={num(s.cancelingAtPeriodEnd)} />
                </div>
              </Card>
            </div>
            <Card
              className={d.wide}
              title={t('Удержание подписчиков по месяцам')}
              note={t('Когорта: месяц первой оплаты подписки. Ячейка: доля когорты, которая платила через N месяцев. Ячейка с «…» - текущий месяц, он ещё не закончился.')}
            >
              {data.cohorts.length === 0 ? (
                <p className={a.muted}>{t('Пока нет оплаченных подписок.')}</p>
              ) : (
                <CohortTable rows={data.cohorts} format={num} />
              )}
            </Card>
          </section>

          {/* ---------- Аудитория ---------- */}
          <section id="audience" className={d.section}>
            <h2 className={a.h2}>{t('Аудитория')}</h2>
            <div className={d.grid2}>
              <Card title={t('Активные пользователи')} total={num(k.activeUsers)} note={g === 'day' ? t('Уникальные за день.') : t('Уникальные за неделю или месяц.')}>
                <TimeChart points={series} granularity={g} format={num} type="line" series={[{ key: 'au', label: t('Активные'), value: (x: PlatformSeriesPoint) => x.activeUsers }]} />
              </Card>
              <Card title={t('Регистрации')} total={num(k.newUsers)}>
                <TimeChart
                  points={series}
                  granularity={g}
                  format={num}
                  series={[
                    { key: 'u', label: t('Зрители'), value: (x: PlatformSeriesPoint) => Math.max(x.newUsers - x.newCreators, 0) },
                    { key: 'c', label: t('Стали авторами'), value: (x: PlatformSeriesPoint) => x.newCreators },
                  ]}
                />
              </Card>
            </div>
          </section>

          {/* ---------- Контент ---------- */}
          <section id="content" className={d.section}>
            <h2 className={a.h2}>{t('Контент и просмотры')}</h2>
            <div className={d.stats}>
              <Stat label={t('Опубликовано постов')} value={num(k.postsPublished)} />
              <Stat label={t('Загружено видео')} value={t('{0} · {1} ч', num(data.media.videosUploaded), data.media.videoHours)} />
              <Stat label={t('Всего видео на платформе')} value={t('{0} ч', num(data.media.totalVideoHours))} />
              <Stat label={t('Файлы в хранилище')} value={t('{0} ГБ', data.media.storageGb)} />
              <Stat label={t('Комментарии')} value={num(k.comments)} />
              <Stat label={t('Лайки')} value={num(k.likes)} />
              <Stat label={t('Жалобы')} value={num(k.reports)} />
            </div>
            <div className={d.grid2}>
              <Card title={t('Просмотры и досмотры')} total={num(k.views)}>
                <TimeChart
                  points={series}
                  granularity={g}
                  format={num}
                  type="line"
                  series={[
                    { key: 'v', label: t('Просмотры'), value: (x: PlatformSeriesPoint) => x.views },
                    { key: 'c', label: t('Досмотры'), value: (x: PlatformSeriesPoint) => x.completions },
                  ]}
                />
              </Card>
              <Card title={t('Время просмотра')} total={dur(k.watchSec)}>
                <TimeChart points={series} granularity={g} format={dur} series={[{ key: 'w', label: t('Время просмотра'), value: (x: PlatformSeriesPoint) => x.watchSec }]} />
              </Card>
            </div>
            <Card className={d.wide} title={t('Когда смотрят')} note={t('Просмотры по дням недели и часам, время Ташкента.')}>
              <Heatmap cells={data.heatmap} format={num} />
            </Card>
            <Card className={d.wide} title={t('Популярные посты за период')}>
              {data.topPosts.length === 0 ? (
                <p className={a.muted}>{t('За период посты никто не открывал.')}</p>
              ) : (
                <div className={a.scroll}>
                  <table className={a.table}>
                    <thead>
                      <tr>
                        <th>{t('Пост')}</th>
                        <th>{t('Автор')}</th>
                        <th className={a.num}>{t('Просмотры')}</th>
                        <th className={a.num}>{t('Досмотры')}</th>
                        <th className={a.num}>{t('Время просмотра')}</th>
                        <th className={a.num}>{t('Лайки')}</th>
                        <th className={a.num}>{t('Комментарии')}</th>
                        <th className={a.num}>{t('Продажи')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topPosts.map((x) => (
                        <tr key={x.id}>
                          <td>
                            <Link href={`/p/${x.id}`}>{x.title}</Link>
                          </td>
                          <td>@{x.creatorHandle}</td>
                          <td className={a.num}>{num(x.views)}</td>
                          <td className={a.num}>{pct(x.completions, x.views)}</td>
                          <td className={a.num}>{dur(x.watchSec)}</td>
                          <td className={a.num}>{num(x.likes)}</td>
                          <td className={a.num}>{num(x.comments)}</td>
                          <td className={a.num}>{x.salesTiyin ? formatSum(x.salesTiyin) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </section>

          {/* ---------- Устройства и регионы ---------- */}
          <section id="devices" className={d.section}>
            <h2 className={a.h2}>{t('Устройства и регионы')}</h2>
            <div className={d.grid2}>
              <Card title={t('Устройства: активные пользователи')} note={t('Один человек может заходить с нескольких устройств.')}>
                <BarList
                  format={num}
                  rows={data.devices
                    .filter((x) => x.activeUsers > 0 || x.client !== 'other')
                    .map((x) => ({ key: x.client, label: t(CLIENT_LABELS[x.client]), value: x.activeUsers }))}
                  empty={t('Данных об устройствах за период пока нет.')}
                />
              </Card>
              <Card title={t('Устройства: подробно')}>
                <div className={a.scroll}>
                  <table className={a.table}>
                    <thead>
                      <tr>
                        <th>{t('Платформа')}</th>
                        <th className={a.num}>{t('Активные')}</th>
                        <th className={a.num}>{t('Регистрации')}</th>
                        <th className={a.num}>{t('Просмотры')}</th>
                        <th className={a.num}>{t('Время просмотра')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.devices.map((x) => (
                        <tr key={x.client}>
                          <td>{t(CLIENT_LABELS[x.client])}</td>
                          <td className={a.num}>{num(x.activeUsers)}</td>
                          <td className={a.num}>{num(x.signups)}</td>
                          <td className={a.num}>{num(x.views)}</td>
                          <td className={a.num}>{dur(x.watchSec)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card
                className={d.wide}
                title={t('Страны и регионы')}
                note={
                  <>
                    {t('По IP при первом заходе за день; сам IP не храним.')}{' '}
                    <a href="https://db-ip.com" target="_blank" rel="noreferrer">
                      IP Geolocation by DB-IP
                    </a>
                  </>
                }
              >
                {data.geo.length === 0 ? (
                  <p className={a.muted}>{t('Данных о регионах за период пока нет.')}</p>
                ) : (
                  <div className={d.grid2}>
                    <BarList
                      format={num}
                      rows={data.geo.map((x) => ({
                        key: `${x.country}|${x.region}`,
                        label: placeName(x.country, x.region, t),
                        value: x.activeUsers,
                      }))}
                      empty={t('Нет активных пользователей.')}
                    />
                    <div className={a.scroll}>
                      <table className={a.table}>
                        <thead>
                          <tr>
                            <th>{t('Регион')}</th>
                            <th className={a.num}>{t('Активные')}</th>
                            <th className={a.num}>{t('Регистрации')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.geo.map((x) => (
                            <tr key={`${x.country}|${x.region}`}>
                              <td>{placeName(x.country, x.region, t)}</td>
                              <td className={a.num}>{num(x.activeUsers)}</td>
                              <td className={a.num}>{num(x.signups)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          </section>

          {/* ---------- Авторы ---------- */}
          <section id="creators" className={d.section}>
            <h2 className={a.h2}>{t('Лучшие авторы за период')}</h2>
            <Card className={d.wide} title={t('По обороту')}>
              {data.topCreators.length === 0 ? (
                <p className={a.muted}>{t('Авторов пока нет.')}</p>
              ) : (
                <div className={a.scroll}>
                  <table className={a.table}>
                    <thead>
                      <tr>
                        <th>{t('Автор')}</th>
                        <th className={a.num}>{t('Оборот')}</th>
                        <th className={a.num}>{t('Комиссия')}</th>
                        <th className={a.num}>{t('Активные подписки')}</th>
                        <th className={a.num}>{t('Пришли')}</th>
                        <th className={a.num}>{t('Ушли')}</th>
                        <th className={a.num}>{t('Просмотры')}</th>
                        <th className={a.num}>{t('Посты')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.topCreators.map((x) => (
                        <tr key={x.id}>
                          <td>
                            <Link href={`/@${x.handle}`}>{x.displayName}</Link>
                            <span className={a.sub}>@{x.handle}</span>
                          </td>
                          <td className={a.num}>{formatSum(x.gmvTiyin)}</td>
                          <td className={a.num}>{formatSum(x.feeTiyin)}</td>
                          <td className={a.num}>{num(x.activeSubscriptions)}</td>
                          <td className={a.num}>{num(x.newSubscriptions)}</td>
                          <td className={a.num}>{num(x.churnedSubscriptions)}</td>
                          <td className={a.num}>{num(x.views)}</td>
                          <td className={a.num}>{num(x.postsPublished)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </section>

          {/* ---------- Промокоды, донаты, покупки ---------- */}
          <section id="monetization" className={d.section}>
            <h2 className={a.h2}>{t('Промокоды, донаты и покупки постов')}</h2>
            <div className={d.grid3}>
              <Card title={t('Промокоды')}>
                <div className={d.stats}>
                  <Stat label={t('Применили')} value={num(data.promo.redemptions)} />
                  <Stat label={t('Скидки на сумму')} value={sum(data.promo.discountTiyin)} />
                  <Stat label={t('Действующих кодов')} value={num(data.promo.activeCodes)} />
                </div>
                {data.promo.top.length > 0 && (
                  <table className={a.table} style={{ marginTop: 12 }}>
                    <tbody>
                      {data.promo.top.map((x) => (
                        <tr key={`${x.creatorHandle}-${x.code}`}>
                          <td>
                            <b>{x.code}</b>
                            <span className={a.sub}>@{x.creatorHandle} · −{x.percentOff}%</span>
                          </td>
                          <td className={a.num}>
                            {num(x.redemptions)}
                            <span className={a.sub}>{sum(x.revenueTiyin)}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
              <Card title={t('Донаты')}>
                <div className={d.stats}>
                  <Stat label={t('Донатов')} value={num(data.donations.count)} />
                  <Stat label={t('Сумма')} value={sum(data.donations.sumTiyin)} />
                  <Stat label={t('Средний донат')} value={sum(data.donations.avgTiyin)} />
                  <Stat label={t('Донатеров')} value={num(data.donations.donors)} />
                </div>
              </Card>
              <Card title={t('Покупки постов')}>
                <div className={d.stats}>
                  <Stat label={t('Покупок')} value={num(data.postSales.count)} />
                  <Stat label={t('Сумма')} value={sum(data.postSales.sumTiyin)} />
                  <Stat label={t('Покупателей')} value={num(data.postSales.buyers)} />
                </div>
                {data.postSales.top.length > 0 && (
                  <table className={a.table} style={{ marginTop: 12 }}>
                    <tbody>
                      {data.postSales.top.map((x) => (
                        <tr key={x.id}>
                          <td>
                            <Link href={`/p/${x.id}`}>{x.title}</Link>
                            <span className={a.sub}>@{x.creatorHandle}</span>
                          </td>
                          <td className={a.num}>
                            {num(x.count)}
                            <span className={a.sub}>{sum(x.sumTiyin)}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function Now({ label, value, href }: { label: string; value: string; href?: string }) {
  const body = (
    <>
      <span>{label}</span>
      <strong>{value}</strong>
    </>
  );
  return href ? (
    <Link href={href} className={d.nowItem}>
      {body}
    </Link>
  ) : (
    <div className={d.nowItem}>{body}</div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={d.stat}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function placeName(
  country: string | null,
  region: string | null,
  t: (s: string, ...a: unknown[]) => string,
) {
  if (!country) return t('Не определено');
  const c = COUNTRY[country] ? t(COUNTRY[country]) : country;
  return region ? `${c}, ${t(region)}` : c;
}

const FAIL: Record<string, string> = {
  card_declined: 'Банк отклонил',
  insufficient_funds: 'Недостаточно денег',
  no_payment_method: 'Нет карты',
  card_expired: 'Карта просрочена',
  provider_unavailable: 'Платёжная система не ответила',
  unknown: 'Неизвестно',
};
const failReason = (code: string, t: (s: string, ...a: unknown[]) => string) =>
  FAIL[code] ? t(FAIL[code]) : code;
