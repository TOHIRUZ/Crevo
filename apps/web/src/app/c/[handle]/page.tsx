import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SiteShell } from '../../_site/SiteShell';
import { CreatorView } from './CreatorView';

export const metadata: Metadata = { title: 'Страница автора · Crevo' };

/** Публичная страница автора: crevo.uz/@handle (rewrite в next.config.ts). */
export default function CreatorPage({ params }: { params: Promise<{ handle: string }> }) {
  return (
    <SiteShell>
      <Suspense fallback={null}>
        <CreatorView params={params} />
      </Suspense>
    </SiteShell>
  );
}
