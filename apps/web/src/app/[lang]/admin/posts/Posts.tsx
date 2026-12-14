'use client';

import Link from 'next/link';
import { api, formatSum } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { Chips, Head, ListTable, Search, Tag, dateTime, num } from '../_ui/Parts';
import a from '../_ui/admin.module.css';
import { act, useList } from '../_ui/useList';

type Row = {
  id: string;
  title: string;
  creator: { handle: string; displayName: string };
  visibility: string;
  draft: boolean;
  publishedAt: string;
  hiddenAt: string | null;
  hiddenReason: string | null;
  priceTiyin: number | null;
  videos: number;
  images: number;
  views: number;
  comments: number;
  openReports: number;
  purchases: number;
};

const VIS: Record<string, string> = {
  public: 'Для всех',
  subscribers: 'Подписчикам',
  tier: 'Тариф',
};

export function Posts() {
  const t = useT();
  const { data, error, filters, set, setPage, reload, setError } = useList<Row>('/admin/posts', { status: '' });

  async function hide(p: Row) {
    const reason = window.prompt(t('Почему скрываем «{0}»? Автор увидит пометку.', p.title));
    if (!reason?.trim()) return;
    await api(`/admin/posts/${p.id}/hide`, { method: 'POST', body: { reason: reason.trim() }, auth: true });
  }

  return (
    <>
      <Head
        title={t('Посты')}
        lead={t('Скрытый пост не видит никто, кроме автора; его нет в ленте, поиске и на странице автора. Действие можно отменить.')}
      />
      <div className={a.toolbar}>
        <Search value={filters.q ?? ''} onChange={(v) => set('q', v)} placeholder={t('Заголовок, @автор или id')} />
        <Chips
          label={t('Статус')}
          value={filters.status}
          onChange={(v) => set('status', v)}
          options={[
            { value: '', label: 'Все' },
            { value: 'published', label: 'Опубликованные' },
            { value: 'reported', label: 'С жалобами' },
            { value: 'hidden', label: 'Скрытые' },
            { value: 'draft', label: 'Черновики' },
          ]}
        />
      </div>
      {error && <div className={a.error}>{error}</div>}
      <ListTable
        data={data}
        onPage={setPage}
        empty={t('Постов не нашли.')}
        head={
          <tr>
            <th>{t('Пост')}</th>
            <th>{t('Доступ')}</th>
            <th>{t('Статус')}</th>
            <th>{t('Опубликован')}</th>
            <th className={a.num}>{t('Просмотры')}</th>
            <th className={a.num}>{t('Комментарии')}</th>
            <th className={a.num}>{t('Жалобы')}</th>
            <th />
          </tr>
        }
        row={(p) => (
          <tr key={p.id}>
            <td>
              <Link href={`/p/${p.id}`}>{p.title}</Link>
              <span className={a.sub}>
                @{p.creator.handle}
                {p.videos > 0 && ` · ▶ ${p.videos}`}
                {p.images > 0 && ` · 🖼 ${p.images}`}
              </span>
            </td>
            <td>
              {t(VIS[p.visibility] ?? p.visibility)}
              {p.priceTiyin && <span className={a.sub}>{t('продаётся за {0}', formatSum(p.priceTiyin))}</span>}
            </td>
            <td>
              {p.hiddenAt ? (
                <>
                  <Tag tone="bad">{t('Скрыт')}</Tag>
                  <span className={a.sub}>
                    {p.hiddenReason === 'author_blocked' ? t('автор заблокирован') : p.hiddenReason}
                  </span>
                </>
              ) : p.draft ? (
                <Tag tone="warn">{t('Черновик')}</Tag>
              ) : (
                <Tag tone="good">{t('Виден')}</Tag>
              )}
            </td>
            <td className={a.nowrap}>{dateTime(p.publishedAt)}</td>
            <td className={a.num}>{num(p.views)}</td>
            <td className={a.num}>{num(p.comments)}</td>
            <td className={a.num}>{p.openReports ? <Tag tone="bad">{num(p.openReports)}</Tag> : '—'}</td>
            <td>
              <div className={a.actions}>
                {p.hiddenAt ? (
                  <button
                    type="button"
                    className={a.btnGhost}
                    onClick={() => act(() => api(`/admin/posts/${p.id}/unhide`, { method: 'POST', auth: true }), reload, setError)}
                  >
                    {t('Вернуть')}
                  </button>
                ) : (
                  <button type="button" className={a.btnDanger} onClick={() => act(() => hide(p), reload, setError)}>
                    {t('Скрыть')}
                  </button>
                )}
              </div>
            </td>
          </tr>
        )}
      />
    </>
  );
}
