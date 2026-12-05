'use client';

import Link from 'next/link';
import { useSyncExternalStore, type ReactNode } from 'react';
import { getToken } from '../../lib/api';
import s from '../studio/studio.module.css';

const noSubscribe = () => () => {};

/** Шапка для зрителя: лента и кабинет со входом, иначе «Войти». */
export function SiteShell({ children }: { children: ReactNode }) {
  // На сервере вход неизвестен (null): ссылки появляются после загрузки в браузере.
  const signedIn = useSyncExternalStore(
    noSubscribe,
    () => Boolean(getToken()),
    () => null,
  );

  return (
    <div className={s.page}>
      <header className={s.top}>
        <Link href="/" className={s.logo}>
          <span className={s.mark}>C</span>Crevo
        </Link>
        <nav className={s.nav}>
          {signedIn === true && (
            <>
              <Link href="/feed">Лента</Link>
              <Link href="/account">Кабинет</Link>
            </>
          )}
          {signedIn === false && <Link href="/login">Войти</Link>}
        </nav>
      </header>
      {children}
    </div>
  );
}
