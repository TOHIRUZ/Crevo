'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { formatSum } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { Chips, Head, ListTable, PROVIDER, SUB_STATUS, Search, Tag, date } from '../_ui/Parts';
import a from '../_ui/admin.module.css';
import { useList } from '../_ui/useList';

type Row = {
  id: string;
  status: string;
  subscriber: { id: string; email: string; displayName: string };
  creator: { handle: string; displayName: string };
  tier: { title: string; priceMonthlyTiyin: number };
  provider: string | null;
  cardMask: string | null;
  promo: { code: string; percentOff: number } | null;
  promoPaymentsLeft: number;
  currentPeriodEnd: string;
  trialEndsAt: string | null;
  createdAt: string;
};

export function Subscriptions() {
  const t = useT();
  const { data, error, filters, set, setPage } = useList<Row>('/admin/subscriptions', { status: '' });
  // Переход с главной админки: /admin/subscriptions?status=past_due.
  useEffect(() => {
    const st = new URLSearchParams(window.location.search).get('status');
    if (st) set('status', st);
  }, [set]);
  return (
    <>
      <Head title={t('Подписки')} lead={t('Одна запись на пару «зритель — автор». Продления и смена тарифа обновляют её.')} />
      <div className={a.toolbar}>
        <Search value={filters.q ?? ''} onChange={(v) => set('q', v)} placeholder={t('Email зрителя или @автор')} />
        <Chips
          label={t('Статус')}
          value={filters.status}
          onChange={(v) => set('status', v)}
          options={[
            { value: '', label: 'Все' },
            { value: 'active', label: 'Активные' },
            { value: 'trial', label: 'Пробные' },
            { value: 'past_due', label: 'Просрочены' },
            { value: 'canceled', label: 'Отменены' },
            { value: 'expired', label: 'Закончились' },
          ]}
        />
      </div>
      {error && <div className={a.error}>{error}</div>}
      <ListTable
        data={data}
        onPage={setPage}
        empty={t('Подписок не нашли.')}
        head={
          <tr>
            <th>{t('Зритель')}</th>
            <th>{t('Автор и тариф')}</th>
            <th>{t('Статус')}</th>
            <th>{t('Оплата')}</th>
            <th>{t('Действует до')}</th>
            <th>{t('С')}</th>
          </tr>
        }
        row={(s) => (
          <tr key={s.id}>
            <td>
              <Link href={`/admin/users/${s.subscriber.id}`}>{s.subscriber.displayName}</Link>
              <span className={a.sub}>{s.subscriber.email}</span>
            </td>
            <td>
              <Link href={`/@${s.creator.handle}`}>@{s.creator.handle}</Link>
              <span className={a.sub}>
                {s.tier.title} · {formatSum(s.tier.priceMonthlyTiyin)}
              </span>
            </td>
            <td>
              <Tag tone={SUB_STATUS[s.status]?.tone}>{t(SUB_STATUS[s.status]?.label ?? s.status)}</Tag>
              {s.trialEndsAt && new Date(s.trialEndsAt) > new Date() && (
                <span className={a.sub}>{t('пробный до {0}', date(s.trialEndsAt))}</span>
              )}
            </td>
            <td>
              {t(PROVIDER[s.provider ?? 'test'] ?? s.provider ?? '')}
              <span className={a.sub}>
                {s.cardMask ?? ''}
                {s.promo && ` · ${s.promo.code} −${s.promo.percentOff}% ×${s.promoPaymentsLeft}`}
              </span>
            </td>
            <td className={a.nowrap}>{date(s.currentPeriodEnd)}</td>
            <td className={a.nowrap}>{date(s.createdAt)}</td>
          </tr>
        )}
      />
    </>
  );
}
