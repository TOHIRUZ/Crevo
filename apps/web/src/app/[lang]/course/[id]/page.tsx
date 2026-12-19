import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate } from '@crevo/shared';
import { langFrom } from '../../../../lib/i18n-server';
import { getCourseSeo, pageMeta, snippet } from '../../../../lib/seo';
import { AppShell } from '../../_watch/AppShell';
import { CoursePage } from './CoursePage';

type Props = { params: Promise<{ lang: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const lang = await langFrom(params);
  const course = await getCourseSeo(id);
  if (!course) return { title: `${translate(lang, 'Курс')} · Crevo` };
  return pageMeta({
    lang,
    path: `/course/${id}`,
    title: `${course.title} — ${translate(lang, 'онлайн-курс')} ${course.creator.displayName} · Crevo`,
    description:
      snippet(course.description) ||
      translate(lang, 'Онлайн-курс {0} на Crevo.', course.creator.displayName),
    image: course.cover?.url ?? null,
  });
}

export default function Page({ params }: Props) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <CoursePage params={params} />
      </Suspense>
    </AppShell>
  );
}
