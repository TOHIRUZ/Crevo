import { Suspense } from 'react';
import { titled } from '../../../../lib/i18n-server';
import { AppShell } from '../../_watch/AppShell';
import { LiveWatch } from './LiveWatch';

type Props = { params: Promise<{ lang: string; id: string }> };

/** Эфиры закрыты и живут недолго: в поиск их не отдаём (noindex). */
export const generateMetadata = titled('Прямой эфир');

export default function LivePage({ params }: Props) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <LiveWatch params={params} />
      </Suspense>
    </AppShell>
  );
}
