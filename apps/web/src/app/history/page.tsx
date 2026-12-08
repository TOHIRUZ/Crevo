import type { Metadata } from 'next';
import { AppShell } from '../_watch/AppShell';
import { History } from './History';

export const metadata: Metadata = { title: 'История · Crevo' };

export default function HistoryPage() {
  return (
    <AppShell>
      <History />
    </AppShell>
  );
}
