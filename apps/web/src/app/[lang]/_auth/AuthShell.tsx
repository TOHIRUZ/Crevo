'use client';

import { LangSwitch } from '../_site/LangSwitch';
import { useT } from '../../../lib/i18n';
import Link from 'next/link';
import type { ReactNode } from 'react';
import s from './form.module.css';

type Props = {
  sideTitle: string;
  sidePoints: string[];
  children: ReactNode;
};

/** Двухколоночная раскладка страниц входа, регистрации и кабинета. */
export function AuthShell({ sideTitle, sidePoints, children }: Props) {
  const t = useT();
  return (
    <div className={s.page}>
      <aside className={s.side}>
        <Link href="/" className={s.sideLogo}>
          <span className={s.sideMark}>C</span>Crevo
        </Link>
        <div>
          <h2 className={s.sideTitle}>{t(sideTitle)}</h2>
          <ul className={s.sideList}>
            {sidePoints.map((p) => (
              <li key={p}>{t(p)}</li>
            ))}
          </ul>
        </div>
        <LangSwitch onDark />
        <p className={s.sideFoot}>{t('© 2026 Crevo · Ташкент')}</p>
      </aside>
      <main className={s.main}>
        <div className={s.card}>
          <Link href="/" className={s.mobileLogo}>
            <span className={s.mobileMark}>C</span>Crevo
          </Link>
          {children}
        </div>
      </main>
    </div>
  );
}
