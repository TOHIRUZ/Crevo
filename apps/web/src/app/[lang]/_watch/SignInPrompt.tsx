'use client';

import { useT } from '../../../lib/i18n';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Empty } from './Lists';

/** Раздел только для вошедших: объясняем зачем и ведём на вход с возвратом сюда. */
export function SignInPrompt({
  icon,
  title,
  text,
}: {
  icon: ReactNode;
  title: string;
  text: string;
}) {
  const t = useT();
  const pathname = usePathname();
  return (
    <Empty
      icon={icon}
      title={title}
      action={{
        href: `/login?next=${encodeURIComponent(pathname)}`,
        label: t('Войти'),
      }}
    >
      {text}
    </Empty>
  );
}
