import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppShell } from '../_watch/AppShell';
import { Browse } from './Browse';

export const metadata: Metadata = { title: 'Главная · Crevo' };

export default function BrowsePage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Browse />
      </Suspense>
    </AppShell>
  );
}
