'use client';

import { useCallback, useEffect, useState } from 'react';
import type { PollInput, PollView } from '@crevo/shared';
import { api } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import { NewPollForm, PollCard } from '../_site/Poll';
import s from './course.module.css';

type PollList = { items: PollView[]; locked: boolean };

/**
 * Опросы курса. Ученикам: список (без опросов секция не видна).
 * В студии (manage): форма нового опроса и список с итогами.
 */
export function CoursePolls({
  courseId,
  manage = false,
  reloadKey,
  classes,
}: {
  courseId: string;
  manage?: boolean;
  reloadKey?: unknown;
  /** Классы секции и заголовка страницы, где показываем (студия со своими стилями). */
  classes?: { section: string; title: string };
}) {
  const t = useT();
  const [list, setList] = useState<PollList | null>(null);

  const load = useCallback(() => {
    api<PollList>(`/courses/${courseId}/polls`, { auth: true })
      .then(setList)
      .catch(() => setList(null));
  }, [courseId]);
  useEffect(load, [load, reloadKey]);

  async function create(input: PollInput) {
    const poll = await api<PollView>(`/courses/${courseId}/polls`, {
      auth: true,
      body: input,
    });
    setList((l) => ({ locked: false, items: [poll, ...(l?.items ?? [])] }));
  }

  const items = list?.items ?? [];
  if (!manage && items.length === 0) return null;
  return (
    <section className={classes?.section ?? s.section}>
      <h2 className={classes?.title ?? s.h2}>
        {manage ? t('Опросы для учеников') : t('Опросы')}
      </h2>
      {manage && (
        <>
          <p className={s.small}>
            {t(
              'Спросите учеников, какой урок записать дальше или что объяснить подробнее. Голосуют только те, кому открыт курс.',
            )}
          </p>
          <NewPollForm onCreate={create} />
        </>
      )}
      <div className={s.polls}>
        {items.map((poll) => (
          <PollCard
            key={poll.id}
            poll={poll}
            onDeleted={() =>
              setList((l) =>
                l
                  ? { ...l, items: l.items.filter((x) => x.id !== poll.id) }
                  : l,
              )
            }
          />
        ))}
      </div>
    </section>
  );
}
