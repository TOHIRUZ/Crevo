import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate, type Lang, type LessonView } from '@crevo/shared';
import { langFrom } from '../../../../lib/i18n-server';
import {
  absoluteUrl,
  courseImagePath,
  getLessonSeo,
  isoDuration,
  localizedPath,
  NOINDEX,
  pageMeta,
  snippet,
} from '../../../../lib/seo';
import { AppShell } from '../../_watch/AppShell';
import { JsonLd } from '../../_site/JsonLd';
import { LessonPage } from './LessonPage';

type Props = { params: Promise<{ lang: string; id: string }> };

/**
 * Урок глазами гостя: пробный (или из бесплатного курса) открыт целиком, у закрытого
 * виден только заголовок. Закрытые уроки в поиск не отдаём (noindex, ссылки
 * учитываются), их место в выдаче занимает страница курса.
 */
function lessonDescription(lang: Lang, l: LessonView) {
  return (
    snippet(l.body) ||
    translate(
      lang,
      'Урок {0} из {1} курса «{2}» — {3} на Crevo.',
      l.number,
      l.total,
      l.course.title,
      l.course.creator.displayName,
    )
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const lang = await langFrom(params);
  const lesson = await getLessonSeo(id);
  if (!lesson) {
    return { title: `${translate(lang, 'Урок')} · Crevo`, robots: NOINDEX };
  }
  const meta = pageMeta({
    lang,
    path: `/lesson/${lesson.id}`,
    title: `${lesson.title} — ${lesson.course.title} · Crevo`,
    description: lessonDescription(lang, lesson),
    image: courseImagePath(lesson.course.id),
    type: lesson.mediaCount.video > 0 ? 'video.other' : 'article',
  });
  return lesson.locked
    ? { ...meta, robots: { index: false, follow: true } }
    : meta;
}

/** schema.org LearningResource: открытый урок как часть курса. */
async function LessonJsonLd({ params }: Props) {
  const { id } = await params;
  const lang = await langFrom(params);
  const l = await getLessonSeo(id);
  if (!l || l.locked) return null;
  const author = {
    '@type': 'Person',
    name: l.course.creator.displayName,
    url: absoluteUrl(`/@${l.course.creator.handle}`),
  };
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'LearningResource',
        url: absoluteUrl(localizedPath(`/lesson/${l.id}`, lang)),
        name: l.title,
        description: lessonDescription(lang, l),
        inLanguage: lang,
        image: absoluteUrl(courseImagePath(l.course.id)),
        isAccessibleForFree: true,
        author,
        ...(l.durationSec ? { timeRequired: isoDuration(l.durationSec) } : {}),
        isPartOf: {
          '@type': 'Course',
          name: l.course.title,
          url: absoluteUrl(localizedPath(`/course/${l.course.id}`, lang)),
        },
      }}
    />
  );
}

export default function Page({ params }: Props) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <LessonJsonLd params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <LessonPage params={params} />
      </Suspense>
    </AppShell>
  );
}
