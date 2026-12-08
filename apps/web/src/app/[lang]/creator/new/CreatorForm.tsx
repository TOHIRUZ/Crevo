'use client';

import { useT } from '../../../../lib/i18n';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { creatorProfileInputSchema } from '@crevo/shared';
import { api, errorText, type CreatorProfile } from '../../../../lib/api';
import s from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';

export function CreatorForm() {
  const t = useT();
  const router = useRouter();
  const { me, error: loadError } = useMe('/creator/new');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const bio = String(form.get('bio') ?? '').trim();
    const parsed = creatorProfileInputSchema.safeParse({
      handle: form.get('handle'),
      displayName: form.get('displayName'),
      ...(bio ? { bio } : {}),
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      setError(
        field === 'handle'
          ? t('Адрес страницы: 3–30 символов, латинские буквы, цифры и _.')
          : field === 'bio'
            ? t('Описание слишком длинное (до 2000 символов).')
            : t('Укажите название страницы.'),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api<CreatorProfile>('/creators', { body: parsed.data, auth: true });
      router.push('/account');
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  if (loadError) return <div className={s.error}>{errorText(loadError)}</div>;
  if (!me) return <p className={s.muted}>{t('Загрузка…')}</p>;

  if (me.creatorProfile) {
    return (
      <>
        <h1 className={s.title}>{t('Страница уже создана')}</h1>
        <p className={s.lead}>
          {t('Ваша страница автора: crevo.uz/@{0}', me.creatorProfile.handle)}
        </p>
        <div className={s.actions}>
          <Link href="/account" className={s.linkBtn}>
            {t('В кабинет')}
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <h1 className={s.title}>{t('Страница автора')}</h1>
      <p className={s.lead}>
        {t(
          'Придумайте адрес и расскажите подписчикам, что они получат. Всё это можно изменить позже.',
        )}
      </p>
      <form className={s.form} onSubmit={onSubmit} noValidate>
        {error && (
          <div className={s.error} role="alert">
            {error}
          </div>
        )}
        <label className={s.field}>
          <span className={s.label}>{t('Адрес страницы')}</span>
          <span className={s.prefixWrap}>
            <span className={s.prefix}>crevo.uz/@</span>
            <input
              className={s.input}
              name="handle"
              required
              minLength={3}
              maxLength={30}
              pattern="[A-Za-z0-9_]+"
              autoCapitalize="none"
              placeholder="your_name"
            />
          </span>
          <span className={s.hint}>
            {t('Латинские буквы, цифры и _, от 3 до 30 символов')}
          </span>
        </label>
        <label className={s.field}>
          <span className={s.label}>{t('Название страницы')}</span>
          <input
            className={s.input}
            name="displayName"
            required
            maxLength={80}
            defaultValue={me.user.displayName}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>{t('О чём ваша страница')}</span>
          <textarea
            className={s.textarea}
            name="bio"
            maxLength={2000}
            placeholder={t(
              'Например: рецепты узбекской кухни с пошаговыми видео каждую неделю',
            )}
          />
        </label>
        <button className={s.submit} type="submit" disabled={busy}>
          {busy ? t('Создаём страницу…') : t('Создать страницу автора')}
        </button>
      </form>
    </>
  );
}
