import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate } from '@crevo/shared';
import { langFrom } from '../../../lib/i18n-server';
import { pageMeta } from '../../../lib/seo';
import { AppShell } from '../_watch/AppShell';
import { Courses } from './Courses';

export async function generateMetadata({
  params,
}: PageProps<'/[lang]/courses'>): Promise<Metadata> {
  const lang = await langFrom(params);
  return pageMeta({
    lang,
    path: '/courses',
    title: `${translate(lang, 'Онлайн-курсы авторов')} · Crevo`,
    description: translate(
      lang,
      'Онлайн-курсы авторов Crevo: уроки с видео, модули и прогресс. Пробные уроки бесплатно, курс навсегда после покупки или по подписке.',
    ),
  });
}

export default function CoursesPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Courses />
      </Suspense>
    </AppShell>
  );
}
