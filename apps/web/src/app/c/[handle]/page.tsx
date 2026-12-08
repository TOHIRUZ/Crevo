import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AppShell } from '../../_watch/AppShell';
import { CreatorView } from './CreatorView';

export const metadata: Metadata = { title: 'Страница автора · Crevo' };

/** Публичная страница автора: crevo.uz/@handle (rewrite в next.config.ts). */
export default function CreatorPage({ params }: { params: Promise<{ handle: string }> }) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <CreatorView params={params} />
      </Suspense>
    </AppShell>
  );
}
