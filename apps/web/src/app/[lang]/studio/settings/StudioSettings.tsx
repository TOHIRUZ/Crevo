'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { StudioMode, StudioSummary } from '@crevo/shared';
import { api, errorText } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { HiddenSections } from '../HiddenSections';
import { saveStudioMode } from '../mode';
import { ModeChoice } from '../ModeChoice';
import s from '../studio.module.css';

/** Настройка кабинета: что автор публикует. */
export function StudioSettings() {
  const t = useT();
  const { me, error: meError } = useMe('/studio/settings');
  const [summary, setSummary] = useState<StudioSummary | null>(null);
  const [picked, setPicked] = useState<StudioMode | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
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

  const value = picked ?? summary.studioMode;

  async function save() {
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      await saveStudioMode(value);
      setSummary((x) => x && { ...x, studioMode: value });
      setSaved(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className={f.title}>{t('Настройка кабинета')}</h1>
      <p className={f.lead}>
        {t(
          'Выберите, что вы публикуете: в меню останутся только нужные разделы. Посты, эфиры и курсы, которые уже есть, не удаляются и остаются доступны зрителям.',
        )}
      </p>
      <section className={s.section}>
        <ModeChoice
          value={value}
          onChange={(mode) => {
            setPicked(mode);
            setSaved(false);
          }}
        />
        {error !== null && <div className={f.error}>{errorText(error)}</div>}
        {saved && (
          <div className={s.notice} role="status">
            {t('Сохранено. Меню кабинета обновлено.')}
          </div>
        )}
        <div>
          <button
            type="button"
            className={s.btn}
            disabled={busy || !value || value === summary.studioMode}
            onClick={() => void save()}
          >
            {busy ? t('Сохраняем…') : t('Сохранить')}
          </button>
        </div>
        <HiddenSections mode={summary.studioMode} summary={summary} />
      </section>
    </>
  );
}
