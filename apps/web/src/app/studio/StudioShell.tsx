import Link from 'next/link';
import type { ReactNode } from 'react';
import s from './studio.module.css';

/** Раскладка кабинета автора: шапка и широкая колонка под посты. */
export function StudioShell({ children }: { children: ReactNode }) {
  return (
    <div className={s.page}>
      <header className={s.top}>
        <Link href="/" className={s.logo}>
          <span className={s.mark}>C</span>Crevo
        </Link>
        <nav className={s.nav}>
          <Link href="/studio">Публикации</Link>
          <Link href="/studio/earnings">Доходы</Link>
          <Link href="/account">Кабинет</Link>
        </nav>
      </header>
      <main className={s.main}>{children}</main>
    </div>
  );
}
