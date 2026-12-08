import type { Metadata } from 'next';
import { AppShell } from '../_watch/AppShell';
import { Feed } from './Feed';

export const metadata: Metadata = { title: 'Подписки · Crevo' };

export default function FeedPage() {
  return (
    <AppShell>
      <Feed />
    </AppShell>
  );
}
