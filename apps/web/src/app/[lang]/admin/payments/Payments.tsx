'use client';

import Link from 'next/link';
import { formatSum } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { Chips, Head, ListTable, PAY_KIND, PAY_STATUS, PROVIDER, Search, Tag, dateTime } from '../_ui/Parts';
import a from '../_ui/admin.module.css';
import { type Paged, useList } from '../_ui/useList';

type Row = {
  id: string;
  createdAt: string;
  kind: string;
  status: string;
  provider: string | null;
  amountTiyin: number;
  feeTiyin: number | null;
  error: string | null;
  providerPaymentId: string | null;
  cardMask: string | null;
  promo: string | null;
  subscriber: { id: string; email: string };
  creatorHandle: string;
};

export function Payments() {
  const t = useT();
  const { data, error, filters, set, setPage } = useList<Row, Paged<Row> & { succeededSumTiyin: number }>(
    '/admin/payments',
    { status: '', kind: '', provider: '' },
  );
  return (
    <>
      <Head
        title={t('Платежи')}
        lead={t('Все списания зрителей. Поиск по email, @автору, id платежа или номеру чека Payme/Click.')}
        right={
          data && (
            <span className={a.muted}>
              {t('Успешных по фильтру: {0}', formatSum(data.succeededSumTiyin))}
            </span>
          )
        }
      />
      <div className={a.toolbar}>
        <Search value={filters.q ?? ''} onChange={(v) => set('q', v)} placeholder={t('Email, @автор, id или чек')} />
        <Chips
          label={t('Статус')}
          value={filters.status}
          onChange={(v) => set('status', v)}
          options={[
            { value: '', label: 'Все' },
            { value: 'succeeded', label: 'Прошли' },
            { value: 'failed', label: 'Не прошли' },
            { value: 'pending', label: 'В обработке' },
          ]}
        />
        <select className={a.select} value={filters.kind} onChange={(e) => set('kind', e.target.value)} aria-label={t('Вид')}>
          <option value="">{t('Все виды')}</option>
          {Object.entries(PAY_KIND).map(([k, v]) => (
            <option key={k} value={k}>
              {t(v)}
            </option>
          ))}
        </select>
        <select className={a.select} value={filters.provider} onChange={(e) => set('provider', e.target.value)} aria-label={t('Платёжная система')}>
          <option value="">{t('Все системы')}</option>
          {['payme', 'click', 'test'].map((k) => (
            <option key={k} value={k}>
              {t(PROVIDER[k])}
            </option>
          ))}
        </select>
      </div>
      {error && <div className={a.error}>{error}</div>}
      <ListTable
        data={data}
        onPage={setPage}
        empty={t('Платежей не нашли.')}
        head={
          <tr>
            <th>{t('Дата')}</th>
            <th>{t('Кто')}</th>
            <th>{t('Что')}</th>
            <th>{t('Статус')}</th>
            <th>{t('Система')}</th>
            <th className={a.num}>{t('Сумма')}</th>
            <th className={a.num}>{t('Комиссия')}</th>
          </tr>
        }
        row={(p) => (
          <tr key={p.id}>
            <td className={a.nowrap}>
              {dateTime(p.createdAt)}
              <span className={a.sub}>{p.id}</span>
            </td>
            <td>
              <Link href={`/admin/users/${p.subscriber.id}`}>{p.subscriber.email}</Link>
              <span className={a.sub}>→ @{p.creatorHandle}</span>
            </td>
            <td>
              {t(PAY_KIND[p.kind] ?? p.kind)}
              {p.promo && <span className={a.sub}>{t('промокод {0}', p.promo)}</span>}
            </td>
            <td>
              <Tag tone={PAY_STATUS[p.status]?.tone}>{t(PAY_STATUS[p.status]?.label ?? p.status)}</Tag>
              {p.error && <span className={a.sub}>{p.error}</span>}
            </td>
            <td>
              {t(PROVIDER[p.provider ?? 'test'] ?? p.provider ?? '')}
              <span className={a.sub}>{[p.cardMask, p.providerPaymentId].filter(Boolean).join(' · ')}</span>
            </td>
            <td className={a.num}>{formatSum(p.amountTiyin)}</td>
            <td className={a.num}>{p.feeTiyin !== null ? formatSum(p.feeTiyin) : '—'}</td>
          </tr>
        )}
      />
    </>
  );
}
