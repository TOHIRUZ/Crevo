import { titled } from '../../../../lib/i18n-server';
import { Suspense } from 'react';
import { AppShell } from '../../_watch/AppShell';
import { CreatorView } from './CreatorView';

export const generateMetadata = titled('Страница автора');

/** Публичная страница автора: crevo.uz/@handle (rewrite в next.config.ts). */
export default function CreatorPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <CreatorView params={params} />
      </Suspense>
    </AppShell>
  );
}
