'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type {
  HomeworkStatus,
  StudioHomework as Item,
  StudioHomeworkPage,
} from '@crevo/shared';
import { api, errorText } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import { timeAgo } from '../../_watch/format';
import { FileList } from '../../lesson/[id]/LessonTasks';
import s from '../studio.module.css';

type Filter = HomeworkStatus | 'all';

const FILTERS: [Filter, string][] = [
  ['submitted', 'Ждут проверки'],
  ['returned', 'На доработке'],
  ['accepted', 'Принятые'],
  ['all', 'Все'],
];

const STATUS: Record<HomeworkStatus, string> = {
  submitted: 'На проверке',
  accepted: 'Принято',
  returned: 'На доработку',
};

/** Работы учеников по всем курсам автора: принять или вернуть с комментарием. */
export function StudioHomework() {
  const t = useT();
  const [filter, setFilter] = useState<Filter>('submitted');
  const [items, setItems] = useState<Item[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = (f: Filter, after: string | null) => {
    const q = new URLSearchParams();
    if (f !== 'all') q.set('status', f);
    if (after) q.set('cursor', after);
    return api<StudioHomeworkPage>(`/studio/homework?${q.toString()}`, {
      auth: true,
    });
  };

  const apply = (page: StudioHomeworkPage, append: boolean) => {
    setItems((list) =>
      append ? [...(list ?? []), ...page.items] : page.items,
    );
    setCursor(page.nextCursor);
    setPending(page.pending);
  };

  useEffect(() => {
    let cancelled = false;
    fetchPage(filter, null)
      .then((page) => !cancelled && apply(page, false))
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [filter]);

  const more = () =>
    fetchPage(filter, cursor)
      .then((page) => apply(page, true))
      .catch((err: unknown) => setError(errorText(err)));

  return (
    <>
      <div className={s.head}>
        <h1 className={f.title}>{t('Домашние задания')}</h1>
        <span className={f.muted}>
          {pending
            ? t('Ждут проверки: {0}', pending)
            : t('Все работы проверены')}
        </span>
      </div>
      <div className={s.tabs}>
        {FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={filter === key ? s.tabOn : s.tab}
            onClick={() => {
              if (key === filter) return;
              setItems(null);
              setFilter(key);
            }}
          >
            {t(label)}
            {key === 'submitted' && pending > 0 && (
              <span className={s.pill} style={{ marginLeft: 6 }}>
                {pending}
              </span>
            )}
          </button>
        ))}
      </div>
      {error && (
        <div className={f.error} style={{ marginTop: 16 }}>
          {error}
        </div>
      )}
      <div className={s.list}>
        {items === null ? (
          <p className={f.muted}>{t('Загрузка…')}</p>
        ) : items.length === 0 ? (
          <div className={s.hwCard}>
            <strong>
              {filter === 'submitted'
                ? t('Новых работ нет')
                : t('Здесь пока пусто')}
            </strong>
            <span className={f.muted}>
              {t(
                'Добавьте домашнее задание в урок курса: ученики сдадут работы, и они появятся здесь.',
              )}
            </span>
          </div>
        ) : (
          items.map((it) => (
            <Card
              key={it.id}
              item={it}
              onSaved={(saved) => {
                // Проверенная работа остаётся в списке до смены вкладки: автор видит результат.
                setItems((list) =>
                  (list ?? []).map((x) => (x.id === saved.id ? saved : x)),
                );
                if (it.status === 'submitted' && saved.status !== 'submitted')
                  setPending((n) => Math.max(0, n - 1));
              }}
            />
          ))
        )}
      </div>
      {cursor && (
        <div style={{ marginTop: 16 }}>
          <button type="button" className={s.ghost} onClick={() => void more()}>
            {t('Показать ещё')}
          </button>
        </div>
      )}
    </>
  );
}

function Card({ item, onSaved }: { item: Item; onSaved: (it: Item) => void }) {
  const t = useT();
  const [feedback, setFeedback] = useState(item.feedback ?? '');
  const [reviewing, setReviewing] = useState(item.status === 'submitted');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function review(status: 'accepted' | 'returned') {
    if (status === 'returned' && !feedback.trim()) {
      setError(t('Напишите, что исправить.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await api<Item>(`/homework/${item.id}`, {
        method: 'PATCH',
        body: { status, feedback },
        auth: true,
      });
      onSaved(saved);
      setReviewing(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={s.hwCard}>
      <div className={s.hwMeta}>
        <strong>{item.student.displayName}</strong>
        <span>
          <Link href={`/lesson/${item.lesson.id}`}>{item.lesson.title}</Link>
          {' · '}
          {item.course.title}
        </span>
        <span>{timeAgo(item.submittedAt)}</span>
        <span className={s.statusTag} data-status={item.status}>
          {t(STATUS[item.status])}
        </span>
      </div>
      <div className={s.hwPrompt}>{item.lesson.homework}</div>
      {item.text && <div className={s.hwText}>{item.text}</div>}
      <FileList files={item.files} />
      {reviewing ? (
        <>
          <textarea
            className={f.textarea}
            style={{ minHeight: 70 }}
            placeholder={t(
              'Комментарий ученику (обязателен, если возвращаете)',
            )}
            value={feedback}
            maxLength={5000}
            onChange={(e) => setFeedback(e.target.value)}
          />
          <div className={s.hwActions}>
            <button
              type="button"
              className={s.btn}
              disabled={busy}
              onClick={() => void review('accepted')}
            >
              {t('Принять')}
            </button>
            <button
              type="button"
              className={s.ghost}
              disabled={busy}
              onClick={() => void review('returned')}
            >
              {t('Вернуть на доработку')}
            </button>
            {item.status !== 'submitted' && (
              <button
                type="button"
                className={s.linkBtn}
                onClick={() => setReviewing(false)}
              >
                {t('Отмена')}
              </button>
            )}
            {error && <span className={f.error}>{error}</span>}
          </div>
        </>
      ) : (
        <>
          {item.feedback && (
            <div className={s.hwText} style={{ color: 'var(--muted)' }}>
              {t('Ваш комментарий: {0}', item.feedback)}
            </div>
          )}
          <div className={s.hwActions}>
            <button
              type="button"
              className={s.linkBtn}
              onClick={() => setReviewing(true)}
            >
              {t('Изменить оценку')}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
