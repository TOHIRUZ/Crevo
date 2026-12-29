'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import type { MailState } from '@crevo/shared';
import { api, errorText } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { useMe } from '../../_auth/useMe';
import a from './admin.module.css';

type NavItem = { href: string; label: string; badge?: keyof Counts };

type Counts = { mail: number; reports: number; payouts: number };

/** Событие окна: счётчики в меню изменились (например, прочитали письмо). */
export const ADMIN_COUNTS_EVENT = 'crevo:admin-counts';

const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Аналитика',
    items: [{ href: '/admin', label: 'Обзор и аналитика' }],
  },
  {
    group: 'Люди',
    items: [
      { href: '/admin/users', label: 'Пользователи' },
      { href: '/admin/creators', label: 'Авторы' },
    ],
  },
  {
    group: 'Поддержка',
    items: [{ href: '/admin/mail', label: 'Почта', badge: 'mail' }],
  },
  {
    group: 'Модерация',
    items: [
      { href: '/admin/reports', label: 'Жалобы', badge: 'reports' },
      { href: '/admin/posts', label: 'Посты' },
      { href: '/admin/comments', label: 'Комментарии' },
    ],
  },
  {
    group: 'Деньги',
    items: [
      { href: '/admin/subscriptions', label: 'Подписки' },
      { href: '/admin/payments', label: 'Платежи' },
      { href: '/admin/payouts', label: 'Выплаты авторам', badge: 'payouts' },
    ],
  },
  {
    group: 'Система',
    items: [{ href: '/admin/audit', label: 'Журнал действий' }],
  },
];

/**
 * Раскладка админки: меню слева (на телефоне сверху), проверка роли admin.
 * Сервер всё равно проверяет роль на каждом запросе; здесь только понятный экран для остальных.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const t = useT();
  const path = usePathname();
  const here = path.replace(/^\/(ru|uz)(?=\/|$)/, '') || '/';
  const { me, error } = useMe(here);
  const isAdmin = me?.user.role === 'admin';
  const [counts, setCounts] = useState<Counts | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    const load = () =>
      void Promise.all([
        api<{ total: number }>('/admin/reports?status=open', { auth: true }),
        api<unknown[]>('/admin/payouts?status=requested', { auth: true }),
        api<MailState>('/admin/mail/state', { auth: true }),
      ])
        .then(
          ([r, p, m]) =>
            !cancelled &&
            setCounts({ reports: r.total, payouts: p.length, mail: m.unread }),
        )
        .catch(() => undefined);
    load();
    window.addEventListener(ADMIN_COUNTS_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(ADMIN_COUNTS_EVENT, load);
    };
  }, [isAdmin, here]);

  let body: ReactNode = children;
  if (error) body = <div className={a.error}>{errorText(error)}</div>;
  else if (!me) body = <p className={a.muted}>{t('Загрузка…')}</p>;
  else if (!isAdmin)
    body = (
      <div className={a.error}>{t('Раздел только для администраторов.')}</div>
    );

  return (
    <div className={a.page}>
      <aside className={a.side}>
        <Link href="/" className={a.logo}>
          <span className={a.mark}>C</span>Crevo <small>{t('Админка')}</small>
        </Link>
        {isAdmin &&
          NAV.map((g) => (
            <div key={g.group} style={{ display: 'contents' }}>
              <div className={a.group}>{t(g.group)}</div>
              {g.items.map((i) => {
                const on =
                  i.href === '/admin' ? here === '/admin' : here.startsWith(i.href);
                const badge = i.badge && counts ? counts[i.badge] : 0;
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    className={on ? a.linkOn : a.link}
                    aria-current={on ? 'page' : undefined}
                  >
                    {t(i.label)}
                    {badge > 0 && <span className={a.count}>{badge}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        {me && (
          <div className={a.sideFoot}>
            <span>{me.user.email}</span>
            <Link href="/account">{t('← На сайт')}</Link>
          </div>
        )}
      </aside>
      <main className={a.main}>{body}</main>
    </div>
  );
}
