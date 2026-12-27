import type { ReactNode } from 'react';
import { titled } from '../../../lib/i18n-server';
import { AppShell } from '../_watch/AppShell';
import { MessagesFrame } from './MessagesFrame';

export const generateMetadata = titled('Сообщения');

/** Список слева общий для всех переписок: при переходе между ними он не перезагружается. */
export default function MessagesLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <MessagesFrame>{children}</MessagesFrame>
    </AppShell>
  );
}
