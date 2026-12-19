import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate } from '@crevo/shared';
import { langFrom } from '../../../lib/i18n-server';
import {
  absoluteUrl,
  getCoursesSeo,
  localizedPath,
  pageMeta,
} from '../../../lib/seo';
import { JsonLd } from '../_site/JsonLd';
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

/** schema.org ItemList: каталог как список курсов (для карусели курсов в Google). */
async function CoursesJsonLd({
  params,
}: {
  params: PageProps<'/[lang]/courses'>['params'];
}) {
  const lang = await langFrom(params);
  const courses = await getCoursesSeo();
  if (!courses.length) return null;
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement: courses.map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: absoluteUrl(localizedPath(`/course/${c.id}`, lang)),
        })),
      }}
    />
  );
}

export default function CoursesPage(props: PageProps<'/[lang]/courses'>) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <CoursesJsonLd params={props.params} />
      </Suspense>
      <Suspense fallback={null}>
        <Courses />
      </Suspense>
    </AppShell>
  );
}
