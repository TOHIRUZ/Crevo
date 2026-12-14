'use client';

import Link from 'next/link';
import { formatSum } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { Chips, Head, ListTable, Search, Tag, date, num } from '../_ui/Parts';
import a from '../_ui/admin.module.css';
import { useList } from '../_ui/useList';

type Row = {
  id: string;
  handle: string;
  displayName: string;
  email: string;
  userId: string;
  createdAt: string;
  blockedAt: string | null;
  gmvTiyin: number;
  feeTiyin: number;
  balanceTiyin: number;
  activeSubscriptions: number;
  posts: number;
  tiers: number;
};

export function Creators() {
  const t = useT();
  const { data, error, filters, set, setPage } = useList<Row>('/admin/creators', { sort: '' });
  return (
    <>
      <Head
        title={t('Авторы')}
        lead={t('Оборот и комиссия за всё время, баланс к выплате и действующие подписки. Аналитика за период: на главной странице админки.')}
      />
      <div className={a.toolbar}>
        <Search value={filters.q ?? ''} onChange={(v) => set('q', v)} placeholder={t('@адрес, имя или email')} />
        <Chips
          label={t('Сортировка')}
          value={filters.sort}
          onChange={(v) => set('sort', v)}
          options={[
            { value: '', label: 'По обороту' },
            { value: 'subs', label: 'По подписчикам' },
            { value: 'balance', label: 'По балансу' },
            { value: 'posts', label: 'По постам' },
            { value: 'new', label: 'Новые' },
          ]}
        />
      </div>
      {error && <div className={a.error}>{error}</div>}
      <ListTable
        data={data}
        onPage={setPage}
        empty={t('Авторов не нашли.')}
        head={
          <tr>
            <th>{t('Автор')}</th>
            <th>{t('С')}</th>
            <th className={a.num}>{t('Активные подписки')}</th>
            <th className={a.num}>{t('Оборот')}</th>
            <th className={a.num}>{t('Комиссия')}</th>
            <th className={a.num}>{t('Баланс')}</th>
            <th className={a.num}>{t('Посты')}</th>
            <th className={a.num}>{t('Тарифы')}</th>
          </tr>
        }
        row={(c) => (
          <tr key={c.id}>
            <td>
              <Link href={`/admin/users/${c.userId}`}>{c.displayName}</Link>{' '}
              {c.blockedAt && <Tag tone="bad">{t('Заблокирован')}</Tag>}
              <span className={a.sub}>
                <Link href={`/@${c.handle}`}>@{c.handle}</Link> · {c.email}
              </span>
            </td>
            <td className={a.nowrap}>{date(c.createdAt)}</td>
            <td className={a.num}>{num(c.activeSubscriptions)}</td>
            <td className={a.num}>{formatSum(c.gmvTiyin)}</td>
            <td className={a.num}>{formatSum(c.feeTiyin)}</td>
            <td className={a.num}>{formatSum(c.balanceTiyin)}</td>
            <td className={a.num}>{num(c.posts)}</td>
            <td className={a.num}>{num(c.tiers)}</td>
          </tr>
        )}
      />
    </>
  );
}
