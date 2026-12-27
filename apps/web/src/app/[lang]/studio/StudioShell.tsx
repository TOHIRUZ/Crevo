'use client';

import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { shows, useStudioMode } from './mode';
import s from './studio.module.css';

/** Раскладка кабинета автора: шапка и широкая колонка под посты. */
export function StudioShell({ children }: { children: ReactNode }) {
  const t = useT();
  // undefined: режим ещё загружается, показываем только общие разделы.
  const mode = useStudioMode();
  return (
    <div className={s.page}>
      <header className={s.top}>
        <Link href="/" className={s.logo}>
          <span className={s.mark}>C</span>Crevo
        </Link>
        <nav className={s.nav}>
          {/* Первый раздел режима открывается главной кабинета. */}
          {shows(mode, 'content') && (
            <Link href="/studio">{t('Публикации')}</Link>
          )}
          {shows(mode, 'courses') && (
            <>
              <Link href={mode === 'courses' ? '/studio' : '/studio/courses'}>
                {t('Курсы')}
              </Link>
              <Link href="/studio/homework">{t('Домашние задания')}</Link>
            </>
          )}
          {shows(mode, 'content') && (
            <Link href="/studio/live">{t('Эфиры')}</Link>
          )}
          <Link href="/studio/messages">{t('Сообщения')}</Link>
          <Link href="/studio/analytics">{t('Аналитика')}</Link>
          <Link href="/studio/tiers">{t('Тарифы')}</Link>
          <Link href="/studio/earnings">{t('Доходы')}</Link>
          <Link href="/studio/settings">{t('Настройка')}</Link>
          <Link href="/account">{t('Кабинет')}</Link>
        </nav>
      </header>
      <main className={s.main}>{children}</main>
    </div>
  );
}
