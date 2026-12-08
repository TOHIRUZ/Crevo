import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate } from '@crevo/shared';
import { langFrom } from '../../../lib/i18n-server';
import { pageMeta } from '../../../lib/seo';
import { AppShell } from '../_watch/AppShell';
import { Browse } from './Browse';

export async function generateMetadata({
  params,
}: PageProps<'/[lang]/browse'>): Promise<Metadata> {
  const lang = await langFrom(params);
  // Поиск ?q= ведёт canonical на саму /browse: результаты поиска не индексируем отдельно.
  return pageMeta({
    lang,
    path: '/browse',
    title: `${translate(lang, 'Видео и посты авторов')} · Crevo`,
    description: translate(
      lang,
      'Новые видео, фото и посты авторов на Crevo. Часть открыта всем, остальное по подписке.',
    ),
  });
}

export default function BrowsePage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Browse />
      </Suspense>
    </AppShell>
  );
}
