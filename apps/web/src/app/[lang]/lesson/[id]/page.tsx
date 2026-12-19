import { Suspense } from 'react';
import { titled } from '../../../../lib/i18n-server';
import { AppShell } from '../../_watch/AppShell';
import { LessonPage } from './LessonPage';

export const generateMetadata = titled('Урок');

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <LessonPage params={params} />
      </Suspense>
    </AppShell>
  );
}
