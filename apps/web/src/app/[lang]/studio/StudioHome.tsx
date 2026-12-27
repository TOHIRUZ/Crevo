'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { StudioMode, StudioSummary } from '@crevo/shared';
import { api, errorText } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import f from '../_auth/form.module.css';
import { useMe } from '../_auth/useMe';
import { StudioCourses } from './courses/StudioCourses';
import { FirstSteps } from './FirstSteps';
import { HiddenSections } from './HiddenSections';
import { saveStudioMode } from './mode';
import { ModeChoice } from './ModeChoice';
import { StudioPosts } from './posts/StudioPosts';
import s from './studio.module.css';

/** Главная кабинета: первые шаги и список того, что автор публикует. */
export function StudioHome() {
  const t = useT();
  const { me, error: meError } = useMe('/studio');
  const [summary, setSummary] = useState<StudioSummary | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const isCreator = Boolean(me?.creatorProfile);

  useEffect(() => {
    if (!isCreator) return;
    let cancelled = false;
    api<StudioSummary>('/creators/me/studio', { auth: true })
      .then((r) => !cancelled && setSummary(r))
      .catch((err: unknown) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, [isCreator]);

  async function choose(mode: StudioMode) {
    setBusy(true);
    setError(null);
    try {
      await saveStudioMode(mode);
      setSummary((x) => x && { ...x, studioMode: mode });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (meError) return <div className={f.error}>{errorText(meError)}</div>;
  if (!me) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile) {
    return (
      <div className={s.empty}>
        <strong>{t('Кабинет доступен авторам')}</strong>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу автора')}
        </Link>
      </div>
    );
  }
  if (!summary)
    return error ? (
      <div className={f.error}>{errorText(error)}</div>
    ) : (
      <p className={f.muted}>{t('Загрузка…')}</p>
    );

  const mode = summary.studioMode;
  return (
    <>
      {error !== null && <div className={f.error}>{errorText(error)}</div>}
      {mode === null ? (
        // Страница создана до появления выбора: спрашиваем один раз.
        <section className={s.panel} aria-busy={busy}>
          <h2 className={s.sectionTitle}>{t('Что вы публикуете?')}</h2>
          <p className={f.muted}>
            {t(
              'Уберём из кабинета лишние разделы. Уже опубликованное останется, выбор можно поменять в «Настройке».',
            )}
          </p>
          <ModeChoice
            value={null}
            onChange={(next) => !busy && void choose(next)}
          />
        </section>
      ) : (
        <>
          <HiddenSections mode={mode} summary={summary} />
          <FirstSteps mode={mode} summary={summary} />
        </>
      )}
      {mode === 'courses' ? <StudioCourses /> : <StudioPosts />}
    </>
  );
}
