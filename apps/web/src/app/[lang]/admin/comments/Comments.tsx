'use client';

import Link from 'next/link';
import { api } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { Chips, Head, ListTable, Search, Tag, dateTime, num } from '../_ui/Parts';
import a from '../_ui/admin.module.css';
import { act, useList } from '../_ui/useList';

type Row = {
  id: string;
  body: string;
  createdAt: string;
  parentId: string | null;
  author: { id: string; displayName: string; email: string };
  post: { id: string; title: string };
  likes: number;
  replies: number;
  openReports: number;
};

export function Comments() {
  const t = useT();
  const { data, error, filters, set, setPage, reload, setError } = useList<Row>('/admin/comments', { status: '' });
  return (
    <>
      <Head title={t('Комментарии')} lead={t('Новые сверху. Удалённый комментарий исчезает вместе с ответами, вернуть его нельзя.')} />
      <div className={a.toolbar}>
        <Search value={filters.q ?? ''} onChange={(v) => set('q', v)} placeholder={t('Текст или email автора')} />
        <Chips
          label={t('Фильтр')}
          value={filters.status}
          onChange={(v) => set('status', v)}
          options={[
            { value: '', label: 'Все' },
            { value: 'reported', label: 'С жалобами' },
          ]}
        />
      </div>
      {error && <div className={a.error}>{error}</div>}
      <ListTable
        data={data}
        onPage={setPage}
        empty={t('Комментариев нет.')}
        head={
          <tr>
            <th>{t('Комментарий')}</th>
            <th>{t('Кто')}</th>
            <th>{t('Пост')}</th>
            <th>{t('Когда')}</th>
            <th className={a.num}>{t('Жалобы')}</th>
            <th />
          </tr>
        }
        row={(c) => (
          <tr key={c.id}>
            <td>
              <div className={a.clip}>{c.body}</div>
              <span className={a.sub}>
                {c.parentId ? t('ответ') : t('комментарий')} · ♥ {num(c.likes)}
                {c.replies > 0 && ` · ${t('ответов: {0}', c.replies)}`}
              </span>
            </td>
            <td>
              <Link href={`/admin/users/${c.author.id}`}>{c.author.displayName}</Link>
              <span className={a.sub}>{c.author.email}</span>
            </td>
            <td>
              <Link href={`/p/${c.post.id}`}>{c.post.title}</Link>
            </td>
            <td className={a.nowrap}>{dateTime(c.createdAt)}</td>
            <td className={a.num}>{c.openReports ? <Tag tone="bad">{num(c.openReports)}</Tag> : '—'}</td>
            <td>
              <div className={a.actions}>
                <button
                  type="button"
                  className={a.btnDanger}
                  onClick={() =>
                    window.confirm(t('Удалить комментарий навсегда?')) &&
                    act(() => api(`/admin/comments/${c.id}`, { method: 'DELETE', auth: true }), reload, setError)
                  }
                >
                  {t('Удалить')}
                </button>
              </div>
            </td>
          </tr>
        )}
      />
    </>
  );
}
