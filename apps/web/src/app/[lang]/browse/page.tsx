import { titled } from '../../../lib/i18n-server';
import { Suspense } from 'react';
import { AppShell } from '../_watch/AppShell';
import { Browse } from './Browse';

export const generateMetadata = titled('Главная');

export default function BrowsePage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Browse />
      </Suspense>
    </AppShell>
  );
}
