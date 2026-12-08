import type { Metadata } from 'next';
import { AppShell } from '../_watch/AppShell';
import { ContinueWatching } from './ContinueWatching';

export const metadata: Metadata = { title: 'Продолжить просмотр · Crevo' };

export default function ContinuePage() {
  return (
    <AppShell>
      <ContinueWatching />
    </AppShell>
  );
}
