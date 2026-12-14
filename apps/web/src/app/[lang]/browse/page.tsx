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
    title: `${translate(lang, 'Новые видео и посты авторов')} · Crevo`,
    description: translate(
      lang,
      'Свежие видео, фото и уроки авторов Crevo. Открытые публикации смотрите бесплатно, закрытые — по подписке на автора.',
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
