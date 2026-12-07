'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { formatTvCode, tvApproveSchema } from '@crevo/shared';
import { api, ApiRequestError, errorText } from '../../lib/api';
import s from '../_auth/form.module.css';
import { useMe } from '../_auth/useMe';

/**
 * Подтверждение входа на телевизоре: ТВ показывает код, зритель вводит его здесь.
 * С QR-кода на экране ТВ код приходит в ?code= и уже подставлен в поле.
 */
export function TvConnect() {
  const params = useSearchParams();
  const initial = params.get('code') ?? '';
  const returnTo = initial ? `/tv?code=${encodeURIComponent(initial)}` : '/tv';
  const { me, error: meError } = useMe(returnTo);
  const [code, setCode] = useState(initial ? formatTvCode(initial) : '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = tvApproveSchema.safeParse({ code });
    if (!parsed.success) {
      setError('Код из 8 букв и цифр, как на экране телевизора.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api('/auth/tv/approve', { body: parsed.data, auth: true });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiRequestError && err.code === 'not_found'
          ? 'Такого кода нет. Проверьте код на экране телевизора.'
          : err instanceof ApiRequestError && err.code === 'code_expired'
            ? 'Код устарел. На телевизоре появится новый, введите его.'
            : errorText(err),
      );
    } finally {
      setBusy(false);
    }
  }

  if (meError) return <div className={s.error}>{errorText(meError)}</div>;
  if (!me) return <p className={s.muted}>Загрузка…</p>;

  if (done) {
    return (
      <>
        <h1 className={s.title}>Готово!</h1>
        <p className={s.lead}>
          Телевизор входит в аккаунт {me.user.email}. Через пару секунд на экране появится ваша лента.
        </p>
        <div className={s.actions}>
          <Link href="/feed" className={s.linkBtn}>
            Лента на сайте
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <h1 className={s.title}>Вход на телевизоре</h1>
      <p className={s.lead}>
        Откройте Crevo на телевизоре и введите код с экрана. Телевизор войдёт в аккаунт {me.user.email}.
      </p>
      <form className={s.form} onSubmit={onSubmit} noValidate>
        {error && (
          <div className={s.error} role="alert">
            {error}
          </div>
        )}
        <label className={s.field}>
          <span className={s.label}>Код с экрана телевизора</span>
          <input
            className={s.input}
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="ABCD-EFGH"
            maxLength={12}
            style={{ fontSize: 22, letterSpacing: 4, textTransform: 'uppercase', textAlign: 'center' }}
            autoFocus={!initial}
          />
        </label>
        <button className={s.submit} type="submit" disabled={busy}>
          {busy ? 'Подключаем…' : 'Подключить телевизор'}
        </button>
      </form>
      <p className={s.alt}>
        Не ваш аккаунт? <Link href={`/login?next=${encodeURIComponent(returnTo)}`}>Войти в другой</Link>
      </p>
    </>
  );
}
