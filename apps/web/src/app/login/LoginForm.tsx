'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { loginSchema } from '@crevo/shared';
import { api, errorText, setToken, type AuthResult } from '../../lib/api';
import s from '../_auth/form.module.css';
import { safeNext } from '../_auth/safeNext';

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = safeNext(params.get('next'), '/account');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const parsed = loginSchema.safeParse({ email: form.get('email'), password: form.get('password') });
    if (!parsed.success) {
      setError('Введите корректный email и пароль.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api<AuthResult>('/auth/login', { body: parsed.data });
      setToken(res.token);
      router.push(next);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className={s.title}>Вход в Crevo</h1>
      <p className={s.lead}>С возвращением! Войдите, чтобы смотреть подписки или управлять страницей автора.</p>
      <form className={s.form} onSubmit={onSubmit} noValidate>
        {error && (
          <div className={s.error} role="alert">
            {error}
          </div>
        )}
        <label className={s.field}>
          <span className={s.label}>Email</span>
          <input className={s.input} name="email" type="email" autoComplete="email" required placeholder="you@example.com" />
        </label>
        <label className={s.field}>
          <span className={s.label}>Пароль</span>
          <input className={s.input} name="password" type="password" autoComplete="current-password" required />
        </label>
        <button className={s.submit} type="submit" disabled={busy}>
          {busy ? 'Входим…' : 'Войти'}
        </button>
      </form>
      <p className={s.alt}>
        Нет аккаунта? <Link href={`/signup${next !== '/account' ? `?next=${encodeURIComponent(next)}` : ''}`}>Зарегистрироваться</Link>
      </p>
    </>
  );
}
