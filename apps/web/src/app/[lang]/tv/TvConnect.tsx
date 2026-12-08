'use client';

import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { formatTvCode, tvApproveSchema } from '@crevo/shared';
import { api, ApiRequestError, errorText } from '../../../lib/api';
import s from '../_auth/form.module.css';
import { useMe } from '../_auth/useMe';

/**
 * Подтверждение входа на телевизоре: ТВ показывает код, зритель вводит его здесь.
 * С QR-кода на экране ТВ код приходит в ?code= и уже подставлен в поле.
 */
export function TvConnect() {
  const t = useT();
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
      setError(t('Код из 8 букв и цифр, как на экране телевизора.'));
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
          ? t('Такого кода нет. Проверьте код на экране телевизора.')
          : err instanceof ApiRequestError && err.code === 'code_expired'
            ? t('Код устарел. На телевизоре появится новый, введите его.')
            : errorText(err),
      );
    } finally {
      setBusy(false);
    }
  }

  if (meError) return <div className={s.error}>{errorText(meError)}</div>;
  if (!me) return <p className={s.muted}>{t('Загрузка…')}</p>;

  if (done) {
    return (
      <>
        <h1 className={s.title}>{t('Готово!')}</h1>
        <p className={s.lead}>
          {t(
            'Телевизор входит в аккаунт {0}. Через пару секунд на экране появится ваша лента.',
            me.user.email,
          )}
        </p>
        <div className={s.actions}>
          <Link href="/feed" className={s.linkBtn}>
            {t('Лента на сайте')}
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <h1 className={s.title}>{t('Вход на телевизоре')}</h1>
      <p className={s.lead}>
        {t(
          'Откройте Crevo на телевизоре и введите код с экрана. Телевизор войдёт в аккаунт {0}.',
          me.user.email,
        )}
      </p>
      <form className={s.form} onSubmit={onSubmit} noValidate>
        {error && (
          <div className={s.error} role="alert">
            {error}
          </div>
        )}
        <label className={s.field}>
          <span className={s.label}>{t('Код с экрана телевизора')}</span>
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
            style={{
              fontSize: 22,
              letterSpacing: 4,
              textTransform: 'uppercase',
              textAlign: 'center',
            }}
            autoFocus={!initial}
          />
        </label>
        <button className={s.submit} type="submit" disabled={busy}>
          {busy ? t('Подключаем…') : t('Подключить телевизор')}
        </button>
      </form>
      <p className={s.alt}>
        {t('Не ваш аккаунт?')}{' '}
        <Link href={`/login?next=${encodeURIComponent(returnTo)}`}>
          {t('Войти в другой')}
        </Link>
      </p>
    </>
  );
}
