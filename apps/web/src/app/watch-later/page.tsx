import type { Metadata } from 'next';
import { AppShell } from '../_watch/AppShell';
import { WatchLater } from './WatchLater';

export const metadata: Metadata = { title: 'Смотреть позже · Crevo' };

export default function WatchLaterPage() {
  return (
    <AppShell>
      <WatchLater />
    </AppShell>
  );
}
