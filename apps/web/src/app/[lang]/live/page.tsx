import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate } from '@crevo/shared';
import { langFrom } from '../../../lib/i18n-server';
import { pageMeta } from '../../../lib/seo';
import { AppShell } from '../_watch/AppShell';
import { LiveList } from './LiveList';

export async function generateMetadata({
  params,
}: PageProps<'/[lang]/live'>): Promise<Metadata> {
  const lang = await langFrom(params);
  return pageMeta({
    lang,
    path: '/live',
    title: `${translate(lang, 'Прямые эфиры авторов')} · Crevo`,
    description: translate(
      lang,
      'Прямые эфиры авторов Crevo: смотрите вживую, пишите в чат, а запись остаётся у подписчиков. На сайте, в приложении и на Smart TV.',
    ),
  });
}

export default function LiveListPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <LiveList />
      </Suspense>
    </AppShell>
  );
}
