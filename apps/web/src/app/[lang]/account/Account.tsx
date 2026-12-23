'use client';

import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { clearToken, creatorPath, errorText } from '../../../lib/api';
import { resetSession } from '../_watch/session';
import { modeLabels } from '../studio/mode';
import s from '../_auth/form.module.css';
import { useMe } from '../_auth/useMe';
import { Billing } from './Billing';
import { DeleteAccount } from './DeleteAccount';

const roleLabels = {
  subscriber: 'Подписчик',
  creator: 'Автор',
  admin: 'Администратор',
} as const;

export function Account() {
  const t = useT();
  const router = useRouter();
  const { me, error } = useMe('/account');

  function logout() {
    clearToken();
    resetSession();
    router.push('/');
  }

  if (error) return <div className={s.error}>{errorText(error)}</div>;
  if (!me) return <p className={s.muted}>{t('Загрузка…')}</p>;

  const { user, creatorProfile } = me;
  return (
    <>
      <h1 className={s.title}>{t('Здравствуйте, {0}!', user.displayName)}</h1>
      <p className={s.lead}>
        {user.email} · {t(roleLabels[user.role])}
      </p>

      {creatorProfile ? (
        <div className={s.box}>
          <span className={s.muted}>{t('Ваша страница автора')}</span>
          <strong>{creatorProfile.displayName}</strong>
          <Link href={creatorPath(creatorProfile.handle)} className={s.muted}>
            crevo.uz/@{creatorProfile.handle} →
          </Link>
          <span className={s.hint}>
            {creatorProfile.studioMode &&
              `${t(modeLabels[creatorProfile.studioMode].title)} · `}
            <Link href="/studio/settings">{t('Настроить кабинет')}</Link>
          </span>
        </div>
      ) : (
        <div className={s.box}>
          <strong>{t('Хотите зарабатывать на своём контенте?')}</strong>
          <span className={s.muted}>
            {t('Создайте страницу автора и назначьте цену подписки.')}
          </span>
        </div>
      )}

      <Billing />

      <div className={s.actions}>
        <Link href="/feed" className={s.linkBtn}>
          {t('Лента подписок')}
        </Link>
        {creatorProfile && (
          <Link href="/studio" className={s.secondary}>
            {t('Кабинет автора')}
          </Link>
        )}
        {!creatorProfile && (
          <Link href="/creator/new" className={s.secondary}>
            {t('Создать страницу автора')}
          </Link>
        )}
        <Link href="/" className={s.secondary}>
          {t('На главную')}
        </Link>
        <button type="button" className={s.secondary} onClick={logout}>
          {t('Выйти')}
        </button>
      </div>

      <DeleteAccount isCreator={Boolean(creatorProfile)} />
    </>
  );
}
