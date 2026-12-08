'use client';

import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { registerSchema } from '@crevo/shared';
import { api, errorText, setToken, type AuthResult } from '../../../lib/api';
import s from '../_auth/form.module.css';
import { safeNext } from '../_auth/safeNext';

export function SignupForm() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const asCreator = params.get('as') === 'creator';
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = registerSchema.safeParse({
      displayName: form.get('displayName'),
      email: form.get('email'),
      password: form.get('password'),
    });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      setError(
        field === 'password'
          ? t('Пароль должен быть не короче 8 символов.')
          : field === 'email'
            ? t('Введите корректный email.')
            : t('Укажите, как вас зовут.'),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<AuthResult>('/auth/register', {
        body: parsed.data,
      });
      setToken(res.token);
      router.push(
        form.get('creator')
          ? '/creator/new'
          : safeNext(params.get('next'), '/browse'),
      );
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className={s.title}>
        {asCreator ? t('Станьте автором') : t('Регистрация')}
      </h1>
      <p className={s.lead}>
        {asCreator
          ? t(
              'Создайте аккаунт, а на следующем шаге придумайте адрес своей страницы.',
            )
          : t('Создайте аккаунт, чтобы подписываться на авторов.')}
      </p>
      <form className={s.form} onSubmit={onSubmit} noValidate>
        {error && (
          <div className={s.error} role="alert">
            {error}
          </div>
        )}
        <label className={s.field}>
          <span className={s.label}>{t('Имя')}</span>
          <input
            className={s.input}
            name="displayName"
            autoComplete="name"
            required
            maxLength={80}
            placeholder={t('Как к вам обращаться')}
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>Email</span>
          <input
            className={s.input}
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="you@example.com"
          />
        </label>
        <label className={s.field}>
          <span className={s.label}>{t('Пароль')}</span>
          <input
            className={s.input}
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
          />
          <span className={s.hint}>{t('Не короче 8 символов')}</span>
        </label>
        <label className={s.check}>
          <input type="checkbox" name="creator" defaultChecked={asCreator} />
          <span>
            {t('Я хочу публиковать контент и создать страницу автора')}
          </span>
        </label>
        <button className={s.submit} type="submit" disabled={busy}>
          {busy ? t('Создаём аккаунт…') : t('Создать аккаунт')}
        </button>
      </form>
      <p className={s.alt}>
        {t('Уже есть аккаунт?')} <Link href="/login">{t('Войти')}</Link>
      </p>
    </>
  );
}
