'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Empty } from './Lists';

/** Раздел только для вошедших: объясняем зачем и ведём на вход с возвратом сюда. */
export function SignInPrompt({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  const pathname = usePathname();
  return (
    <Empty icon={icon} title={title} action={{ href: `/login?next=${encodeURIComponent(pathname)}`, label: 'Войти' }}>
      {text}
    </Empty>
  );
}
