'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { clearToken, creatorPath, errorText } from '../../lib/api';
import { resetSession } from '../_watch/session';
import s from '../_auth/form.module.css';
import { useMe } from '../_auth/useMe';
import { Billing } from './Billing';
import { DeleteAccount } from './DeleteAccount';

const roleLabels = { subscriber: 'Подписчик', creator: 'Автор', admin: 'Администратор' } as const;

export function Account() {
  const router = useRouter();
  const { me, error } = useMe('/account');

  function logout() {
    clearToken();
    resetSession();
    router.push('/');
  }

  if (error) return <div className={s.error}>{errorText(error)}</div>;
  if (!me) return <p className={s.muted}>Загрузка…</p>;

  const { user, creatorProfile } = me;
  return (
    <>
      <h1 className={s.title}>Здравствуйте, {user.displayName}!</h1>
      <p className={s.lead}>
        {user.email} · {roleLabels[user.role]}
      </p>

      {creatorProfile ? (
        <div className={s.box}>
          <span className={s.muted}>Ваша страница автора</span>
          <strong>{creatorProfile.displayName}</strong>
          <Link href={creatorPath(creatorProfile.handle)} className={s.muted}>
            crevo.uz/@{creatorProfile.handle} →
          </Link>
          <span className={s.hint}>Тарифы и статистика появятся здесь в следующих версиях.</span>
        </div>
      ) : (
        <div className={s.box}>
          <strong>Хотите зарабатывать на своём контенте?</strong>
          <span className={s.muted}>Создайте страницу автора и назначьте цену подписки.</span>
        </div>
      )}

      <Billing />

      <div className={s.actions}>
        <Link href="/feed" className={s.linkBtn}>
          Лента подписок
        </Link>
        {creatorProfile && (
          <Link href="/studio" className={s.secondary}>
            Публикации
          </Link>
        )}
        {!creatorProfile && (
          <Link href="/creator/new" className={s.secondary}>
            Создать страницу автора
          </Link>
        )}
        <Link href="/" className={s.secondary}>
          На главную
        </Link>
        <button type="button" className={s.secondary} onClick={logout}>
          Выйти
        </button>
      </div>

      <DeleteAccount isCreator={Boolean(creatorProfile)} />
    </>
  );
}
