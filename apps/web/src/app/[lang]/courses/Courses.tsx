'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CourseSummary } from '@crevo/shared';
import { api, errorText } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import { CapIcon } from '../_watch/icons';
import { useSignedIn } from '../_watch/session';
import p from '../_watch/page.module.css';
import { CourseCard } from '../_course/CourseCard';
import s from '../_course/course.module.css';

type Page = { items: CourseSummary[]; nextCursor: string | null };

/** Каталог курсов; сверху «Мои курсы» для вошедшего зрителя. */
export function Courses() {
  const t = useT();
  const signedIn = useSignedIn();
  const [mine, setMine] = useState<CourseSummary[] | null>(null);
  const [all, setAll] = useState<CourseSummary[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    api<{ items: CourseSummary[] }>('/me/courses', { auth: true })
      .then((r) => !cancelled && setMine(r.items))
      .catch(() => !cancelled && setMine([]));
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  useEffect(() => {
    if (signedIn === null) return;
    let cancelled = false;
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    api<Page>(`/courses${qs}`, { auth: true })
      .then((r) => {
        if (cancelled) return;
        setAll(r.items);
        setCursor(r.nextCursor);
      })
      .catch((err: unknown) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, [query, signedIn]);

  function more() {
    if (!cursor) return;
    const qs = new URLSearchParams({ cursor });
    if (query) qs.set('q', query);
    void api<Page>(`/courses?${qs}`, { auth: true }).then((r) => {
      setAll((prev) => [...(prev ?? []), ...r.items]);
      setCursor(r.nextCursor);
    });
  }

  return (
    <div className={p.page}>
      {mine && mine.length > 0 && !query && (
        <section className={p.shelf} style={{ marginBottom: 40 }}>
          <div className={p.heading}>
            <span className={p.headingIcon}>
              <CapIcon size={22} />
            </span>
            <h1>{t('Мои курсы')}</h1>
          </div>
          <div className={s.grid}>
            {mine.map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
          </div>
        </section>
      )}

      <section className={p.shelf}>
        <div className={p.heading} style={{ flexWrap: 'wrap' }}>
          {!(mine && mine.length > 0 && !query) && (
            <span className={p.headingIcon}>
              <CapIcon size={22} />
            </span>
          )}
          <h2>{t('Онлайн-курсы')}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(q.trim());
            }}
            style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('Поиск курсов')}
              aria-label={t('Поиск курсов')}
              style={{
                height: 40,
                padding: '0 14px',
                borderRadius: 10,
                border: '1px solid var(--line-strong)',
                background: 'var(--surface)',
                color: 'var(--foreground)',
                font: 'inherit',
                minWidth: 220,
              }}
            />
          </form>
        </div>
        {error ? (
          <div className={p.error}>{errorText(error)}</div>
        ) : all === null ? (
          <div className={s.grid}>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className={s.card}>
                <div className={s.cover} />
                <div className={s.body} style={{ height: 70 }} />
              </div>
            ))}
          </div>
        ) : all.length === 0 ? (
          <div className={p.empty}>
            <strong>
              {query ? t('Ничего не нашли') : t('Курсов пока нет')}
            </strong>
            <span>
              {query
                ? t('Попробуйте другие слова.')
                : t('Авторы скоро добавят первые курсы.')}
            </span>
            <Link href="/signup?as=creator" className={p.btn}>
              {t('Создать свой курс')}
            </Link>
          </div>
        ) : (
          <>
            <div className={s.grid}>
              {all.map((c) => (
                <CourseCard key={c.id} course={c} />
              ))}
            </div>
            {cursor && (
              <div style={{ textAlign: 'center', marginTop: 28 }}>
                <button type="button" className={p.btnGhost} onClick={more}>
                  {t('Показать ещё')}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
