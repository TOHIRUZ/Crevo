'use client';

import { useT } from '../../../lib/i18n';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, clearToken, errorText } from '../../../lib/api';
import s from '../_auth/form.module.css';

/** Удаление аккаунта: спрятано за кнопкой, требует пароль. Подписки заканчиваются сразу. */
export function DeleteAccount({ isCreator }: { isCreator: boolean }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/me', { method: 'DELETE', body: { password }, auth: true });
      clearToken();
      router.push('/');
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        className={s.dangerLink}
        onClick={() => setOpen(true)}
      >
        {t('Удалить аккаунт')}
      </button>
    );
  }

  return (
    <form className={`${s.box} ${s.form}`} onSubmit={submit}>
      <strong>{t('Удалить аккаунт навсегда?')}</strong>
      <span className={s.muted}>
        {t(
          'Все подписки закончатся сразу, без возврата за оставшиеся дни. Карты будут отвязаны. {0} Восстановить аккаунт нельзя.',
          isCreator &&
            ' Страница автора, посты и файлы будут удалены, подписчики потеряют доступ.',
        )}
      </span>
      <label className={s.field}>
        <span className={s.label}>{t('Пароль для подтверждения')}</span>
        <input
          className={s.input}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>
      {error ? <div className={s.error}>{errorText(error)}</div> : null}
      <button type="submit" className={s.danger} disabled={busy || !password}>
        {busy ? t('Удаляем…') : t('Удалить аккаунт')}
      </button>
      <button
        type="button"
        className={s.secondary}
        onClick={() => setOpen(false)}
      >
        {t('Отмена')}
      </button>
    </form>
  );
}
