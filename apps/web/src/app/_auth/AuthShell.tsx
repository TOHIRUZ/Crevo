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
  return (
    <div className={s.page}>
      <aside className={s.side}>
        <Link href="/" className={s.sideLogo}>
          <span className={s.sideMark}>C</span>Crevo
        </Link>
        <div>
          <h2 className={s.sideTitle}>{sideTitle}</h2>
          <ul className={s.sideList}>
            {sidePoints.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
        <p className={s.sideFoot}>© 2026 Crevo · Ташкент</p>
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
