'use client';

import Link from 'next/link';
import { useT } from '../../../../lib/i18n';
import { Head, ListTable, dateTime } from '../_ui/Parts';
import a from '../_ui/admin.module.css';
import { useList } from '../_ui/useList';

type Row = {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  note: string | null;
  createdAt: string;
  admin: { email: string; displayName: string };
};

const ACTION: Record<string, string> = {
  block_user: 'Заблокировал пользователя',
  unblock_user: 'Разблокировал пользователя',
  hide_post: 'Скрыл пост',
  unhide_post: 'Вернул пост',
  delete_comment: 'Удалил комментарий',
  resolve_report: 'Принял меры по жалобе',
  dismiss_report: 'Закрыл жалобу без мер',
  send_mail: 'Отправил письмо',
  delete_mail: 'Удалил переписку',
};

export function Audit() {
  const t = useT();
  const { data, error, setPage } = useList<Row>('/admin/audit');
  const target = (r: Row) =>
    r.targetType === 'user' ? (
      <Link href={`/admin/users/${r.targetId}`}>{t('пользователь')}</Link>
    ) : r.targetType === 'post' ? (
      <Link href={`/p/${r.targetId}`}>{t('пост')}</Link>
    ) : r.targetType === 'mail' && r.action !== 'delete_mail' ? (
      <Link href={`/admin/mail/${r.targetId}`}>{t('письмо')}</Link>
    ) : (
      <span className={a.muted}>{r.targetId}</span>
    );
  return (
    <>
      <Head title={t('Журнал действий')} lead={t('Кто из админов что сделал. Записи не удаляются.')} />
      {error && <div className={a.error}>{error}</div>}
      <ListTable
        data={data}
        onPage={setPage}
        empty={t('Действий пока не было.')}
        head={
          <tr>
            <th>{t('Когда')}</th>
            <th>{t('Админ')}</th>
            <th>{t('Действие')}</th>
            <th>{t('С чем')}</th>
            <th>{t('Причина')}</th>
          </tr>
        }
        row={(r) => (
          <tr key={r.id}>
            <td className={a.nowrap}>{dateTime(r.createdAt)}</td>
            <td>{r.admin.email}</td>
            <td>{t(ACTION[r.action] ?? r.action)}</td>
            <td>{target(r)}</td>
            <td>
              <div className={a.clip}>{r.note ?? '—'}</div>
            </td>
          </tr>
        )}
      />
    </>
  );
}
