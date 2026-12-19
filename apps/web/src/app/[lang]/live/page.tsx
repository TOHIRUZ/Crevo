import { Suspense } from 'react';
import { titled } from '../../../lib/i18n-server';
import { AppShell } from '../_watch/AppShell';
import { LiveList } from './LiveList';

export const generateMetadata = titled('Прямые эфиры');

export default function LiveListPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <LiveList />
      </Suspense>
    </AppShell>
  );
}
