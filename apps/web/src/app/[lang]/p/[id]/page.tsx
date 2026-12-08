import { titled } from '../../../../lib/i18n-server';
import { Suspense } from 'react';
import { AppShell } from '../../_watch/AppShell';
import { Watch } from './Watch';

export const generateMetadata = titled('Просмотр');

/** Страница просмотра поста: плеер, автор, оценки, описание, комментарии и «Следующее». */
export default function WatchPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Watch params={params} />
      </Suspense>
    </AppShell>
  );
}
