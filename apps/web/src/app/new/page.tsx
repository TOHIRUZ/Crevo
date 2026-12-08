import type { Metadata } from 'next';
import { AppShell } from '../_watch/AppShell';
import { NewVideos } from './NewVideos';

export const metadata: Metadata = { title: 'Новое · Crevo' };

export default function NewPage() {
  return (
    <AppShell>
      <NewVideos />
    </AppShell>
  );
}
