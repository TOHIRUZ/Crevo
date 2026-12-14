'use client';

import Link from 'next/link';
import { api } from '../../../../lib/api';
import { formatSum } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { CLIENT_LABELS, Chips, Head, ListTable, ROLE, Search, Tag, date, dateTime, num } from '../_ui/Parts';
import a from '../_ui/admin.module.css';
import { act, useList } from '../_ui/useList';

export type AdminUser = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
  lastSeenAt: string | null;
  blockedAt: string | null;
  blockReason: string | null;
  deletedAt: string | null;
  signupClient: string | null;
  signupCountry: string | null;
  signupRegion: string | null;
  creatorProfile: { id: string; handle: string } | null;
  subscriptions: number;
  paidTiyin: number;
};

/** Заблокировать с причиной (её видно в карточке и журнале). */
export async function blockUser(
  u: { id: string; email: string },
  t: (s: string, ...x: unknown[]) => string,
) {
  const reason = window.prompt(t('Причина блокировки {0}:', u.email));
  if (!reason?.trim()) return false;
  await api(`/admin/users/${u.id}/block`, { method: 'POST', body: { reason: reason.trim() }, auth: true });
  return true;
}

export function UserStatus({ u }: { u: Pick<AdminUser, 'blockedAt' | 'deletedAt'> }) {
  const t = useT();
  if (u.deletedAt) return <Tag>{t('Удалён')}</Tag>;
  if (u.blockedAt) return <Tag tone="bad">{t('Заблокирован')}</Tag>;
  return <Tag tone="good">{t('Активен')}</Tag>;
}

export function Users() {
  const t = useT();
  const list = useList<AdminUser>('/admin/users', { status: '', role: '' });
  const { data, error, filters, set, setPage, reload, setError } = list;

  return (
    <>
      <Head
        title={t('Пользователи')}
        lead={t('Поиск по email, имени, @адресу автора или id. Откройте карточку, чтобы увидеть подписки, платежи и устройства.')}
      />
      <div className={a.toolbar}>
        <Search value={filters.q ?? ''} onChange={(v) => set('q', v)} placeholder={t('Email, имя, @автор или id')} />
        <Chips
          label={t('Роль')}
          value={filters.role}
          onChange={(v) => set('role', v)}
          options={[
            { value: '', label: 'Все' },
            { value: 'subscriber', label: 'Зрители' },
            { value: 'creator', label: 'Авторы' },
            { value: 'admin', label: 'Админы' },
          ]}
        />
        <Chips
          label={t('Статус')}
          value={filters.status}
          onChange={(v) => set('status', v)}
          options={[
            { value: '', label: 'Любой' },
            { value: 'active', label: 'Активные' },
            { value: 'blocked', label: 'Заблокированные' },
            { value: 'deleted', label: 'Удалённые' },
          ]}
        />
      </div>
      {error && <div className={a.error}>{error}</div>}
      <ListTable
        data={data}
        onPage={setPage}
        empty={t('Никого не нашли.')}
        head={
          <tr>
            <th>{t('Пользователь')}</th>
            <th>{t('Роль')}</th>
            <th>{t('Статус')}</th>
            <th>{t('Регистрация')}</th>
            <th>{t('Последний заход')}</th>
            <th className={a.num}>{t('Подписки')}</th>
            <th className={a.num}>{t('Заплатил')}</th>
            <th />
          </tr>
        }
        row={(u) => (
          <tr key={u.id}>
            <td>
              <Link href={`/admin/users/${u.id}`}>{u.displayName || '—'}</Link>
              <span className={a.sub}>{u.email}</span>
            </td>
            <td>
              {t(ROLE[u.role] ?? u.role)}
              {u.creatorProfile && <span className={a.sub}>@{u.creatorProfile.handle}</span>}
            </td>
            <td>
              <UserStatus u={u} />
              {u.blockReason && <span className={a.sub}>{u.blockReason}</span>}
            </td>
            <td className={a.nowrap}>
              {date(u.createdAt)}
              <span className={a.sub}>
                {[u.signupClient && t(CLIENT_LABELS[u.signupClient]), u.signupRegion ?? u.signupCountry]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </td>
            <td className={a.nowrap}>{u.lastSeenAt ? dateTime(u.lastSeenAt) : '—'}</td>
            <td className={a.num}>{num(u.subscriptions)}</td>
            <td className={a.num}>{u.paidTiyin ? formatSum(u.paidTiyin) : '—'}</td>
            <td>
              <div className={a.actions}>
                {u.role !== 'admin' && !u.deletedAt &&
                  (u.blockedAt ? (
                    <button
                      type="button"
                      className={a.btnGhost}
                      onClick={() =>
                        act(() => api(`/admin/users/${u.id}/unblock`, { method: 'POST', auth: true }), reload, setError)
                      }
                    >
                      {t('Разблокировать')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={a.btnDanger}
                      onClick={() => act(() => blockUser(u, t), reload, setError)}
                    >
                      {t('Заблокировать')}
                    </button>
                  ))}
              </div>
            </td>
          </tr>
        )}
      />
    </>
  );
}
