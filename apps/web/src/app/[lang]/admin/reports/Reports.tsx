'use client';

import Link from 'next/link';
import { type MediaView, REPORT_REASON_LABELS, type ReportAction, type ReportReason } from '@crevo/shared';
import { api } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { Chips, Head, ListTable, Tag, dateTime } from '../_ui/Parts';
import a from '../_ui/admin.module.css';
import { act, useList } from '../_ui/useList';

type Row = {
  id: string;
  reason: ReportReason;
  details: string;
  snapshot: string;
  status: 'open' | 'resolved' | 'dismissed';
  action: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: string | null;
  reporter: { id: string; displayName: string; email: string };
  target: {
    type: 'post' | 'comment' | 'creator' | 'message' | 'deleted';
    id: string | null;
    postId: string | null;
    text: string;
    hidden?: boolean;
    /** Файлы личного сообщения: другой страницы, где их увидеть, у админа нет. */
    media?: MediaView[];
    userId: string | null;
    userName: string | null;
  };
};

const TARGET: Record<string, string> = {
  post: 'Пост',
  comment: 'Комментарий',
  creator: 'Автор',
  message: 'Сообщение',
  deleted: 'Удалено',
};

const ACTIONS: Record<string, string> = {
  dismiss: 'Нарушения нет',
  hide_post: 'Пост скрыт',
  delete_comment: 'Комментарий удалён',
  delete_message: 'Сообщение удалено',
  block_user: 'Пользователь заблокирован',
};

/** Очередь жалоб: старые сверху. Решение закрывает все открытые жалобы на ту же цель. */
export function Reports() {
  const t = useT();
  const { data, error, filters, set, setPage, reload, setError } = useList<Row>('/admin/reports', { status: 'open' });

  function resolve(r: Row, action: ReportAction) {
    const confirmText: Record<ReportAction, string> = {
      dismiss: t('Закрыть жалобу без мер?'),
      hide_post: t('Скрыть пост?'),
      delete_comment: t('Удалить комментарий навсегда?'),
      delete_message: t('Удалить сообщение у всех получателей? Оно исчезнет, даже если его купили.'),
      block_user: t('Заблокировать {0}? Вход будет закрыт, посты автора скрыты, продления подписок остановлены.', r.target.userName ?? ''),
    };
    if (!window.confirm(confirmText[action])) return;
    void act(
      () => api(`/admin/reports/${r.id}/resolve`, { method: 'POST', body: { action }, auth: true }),
      reload,
      setError,
    );
  }

  return (
    <>
      <Head title={t('Жалобы')} lead={t('Жалобы зрителей на посты, комментарии и авторов. Решение по одной жалобе закрывает все открытые жалобы на то же самое.')} />
      <div className={a.toolbar}>
        <Chips
          label={t('Статус')}
          value={filters.status}
          onChange={(v) => set('status', v)}
          options={[
            { value: 'open', label: 'Ждут решения' },
            { value: 'resolved', label: 'Приняты меры' },
            { value: 'dismissed', label: 'Без нарушений' },
            { value: 'all', label: 'Все' },
          ]}
        />
      </div>
      {error && <div className={a.error}>{error}</div>}
      <ListTable
        data={data}
        onPage={setPage}
        empty={filters.status === 'open' ? t('Новых жалоб нет.') : t('Жалоб нет.')}
        head={
          <tr>
            <th>{t('На что')}</th>
            <th>{t('Причина')}</th>
            <th>{t('Кто пожаловался')}</th>
            <th>{t('Когда')}</th>
            <th />
          </tr>
        }
        row={(r) => (
          <tr key={r.id}>
            <td>
              <Tag tone="info">{t(TARGET[r.target.type])}</Tag>{' '}
              {r.target.postId ? <Link href={`/p/${r.target.postId}`}>{r.target.text}</Link> : r.target.text}
              {r.target.userName && (
                <span className={a.sub}>
                  {r.target.userId ? <Link href={`/admin/users/${r.target.userId}`}>{r.target.userName}</Link> : r.target.userName}
                  {r.target.hidden && ` · ${t('уже скрыт')}`}
                </span>
              )}
              {r.target.media?.map((m, i) => (
                <a key={m.id} className={a.sub} href={m.url ?? m.streamUrl ?? undefined} target="_blank" rel="noreferrer">
                  {t('Файл {0}', i + 1)} {m.fileName}
                </a>
              ))}
            </td>
            <td>
              <b>{t(REPORT_REASON_LABELS[r.reason])}</b>
              {r.details && <div className={`${a.sub} ${a.clip}`}>{r.details}</div>}
            </td>
            <td>
              <Link href={`/admin/users/${r.reporter.id}`}>{r.reporter.displayName}</Link>
              <span className={a.sub}>{r.reporter.email}</span>
            </td>
            <td className={a.nowrap}>{dateTime(r.createdAt)}</td>
            <td>
              {r.status === 'open' ? (
                <div className={a.actions}>
                  <button type="button" className={a.btnGhost} onClick={() => resolve(r, 'dismiss')}>
                    {t('Нарушения нет')}
                  </button>
                  {r.target.type === 'post' && (
                    <button type="button" className={a.btnDanger} onClick={() => resolve(r, 'hide_post')}>
                      {t('Скрыть пост')}
                    </button>
                  )}
                  {r.target.type === 'comment' && (
                    <button type="button" className={a.btnDanger} onClick={() => resolve(r, 'delete_comment')}>
                      {t('Удалить комментарий')}
                    </button>
                  )}
                  {r.target.type === 'message' && !r.target.hidden && (
                    <button type="button" className={a.btnDanger} onClick={() => resolve(r, 'delete_message')}>
                      {t('Удалить сообщение')}
                    </button>
                  )}
                  {r.target.userId && (
                    <button type="button" className={a.btnDanger} onClick={() => resolve(r, 'block_user')}>
                      {t('Заблокировать')}
                    </button>
                  )}
                </div>
              ) : (
                <span className={a.nowrap}>
                  <Tag tone={r.status === 'resolved' ? 'good' : 'none'}>{t(ACTIONS[r.action ?? ''] ?? r.status)}</Tag>
                  <span className={a.sub}>
                    {r.resolvedBy} · {dateTime(r.resolvedAt)}
                  </span>
                </span>
              )}
            </td>
          </tr>
        )}
      />
    </>
  );
}
