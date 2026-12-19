import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate, type CourseDetail, type Lang } from '@crevo/shared';
import { langFrom } from '../../../../lib/i18n-server';
import {
  absoluteUrl,
  courseImagePath,
  getCourseSeo,
  isoDuration,
  localizedPath,
  pageMeta,
  priceSum,
  SITE_URL,
  snippet,
} from '../../../../lib/seo';
import { AppShell } from '../../_watch/AppShell';
import { JsonLd } from '../../_site/JsonLd';
import { CoursePage } from './CoursePage';

type Props = { params: Promise<{ lang: string; id: string }> };

function courseDescription(lang: Lang, c: CourseDetail) {
  return (
    snippet(c.description) ||
    translate(lang, 'Онлайн-курс {0} на Crevo.', c.creator.displayName)
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const lang = await langFrom(params);
  const course = await getCourseSeo(id);
  if (!course) return { title: `${translate(lang, 'Курс')} · Crevo` };
  return pageMeta({
    lang,
    path: `/course/${course.id}`,
    title: `${course.title} — ${translate(lang, 'онлайн-курс')} ${course.creator.displayName} · Crevo`,
    description: courseDescription(lang, course),
    image: courseImagePath(course.id),
  });
}

/**
 * schema.org Course (для блока «Курсы» в Google): название, описание, автор, цена,
 * формат (онлайн) и общая длина видео. Оглавление только по названиям уроков.
 */
async function CourseJsonLd({ params }: Props) {
  const { id } = await params;
  const lang = await langFrom(params);
  const c = await getCourseSeo(id);
  if (!c) return null;
  const url = absoluteUrl(localizedPath(`/course/${c.id}`, lang));
  const author = {
    '@type': 'Person',
    name: c.creator.displayName,
    url: absoluteUrl(`/@${c.creator.handle}`),
  };
  const free = c.access === 'free';
  const offers = free
    ? [{ '@type': 'Offer', category: 'Free', price: '0', priceCurrency: 'UZS' }]
    : [
        ...(c.priceTiyin != null
          ? [
              {
                '@type': 'Offer',
                category: 'Paid',
                price: priceSum(c.priceTiyin),
                priceCurrency: 'UZS',
                url: absoluteUrl(localizedPath(`/course/${c.id}/buy`, lang)),
              },
            ]
          : []),
        ...(c.access !== 'paid'
          ? [{ '@type': 'Offer', category: 'Subscription', url }]
          : []),
      ];
  const lessons = c.modules.flatMap((m) => m.lessons);
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'Course',
        url,
        name: c.title,
        description: courseDescription(lang, c),
        inLanguage: lang,
        image: absoluteUrl(courseImagePath(c.id)),
        provider: { '@type': 'Organization', name: 'Crevo', sameAs: SITE_URL },
        author,
        creator: author,
        ...(c.publishedAt ? { datePublished: c.publishedAt } : {}),
        isAccessibleForFree: free,
        offers,
        hasCourseInstance: {
          '@type': 'CourseInstance',
          courseMode: 'Online',
          instructor: author,
          ...(c.totalDurationSec > 0
            ? { courseWorkload: isoDuration(c.totalDurationSec) }
            : {}),
        },
        ...(c.students > 0
          ? {
              interactionStatistic: {
                '@type': 'InteractionCounter',
                interactionType: 'https://schema.org/RegisterAction',
                userInteractionCount: c.students,
              },
            }
          : {}),
        syllabusSections: c.modules.map((m) => ({
          '@type': 'Syllabus',
          name: m.title,
          description: m.lessons.map((l) => l.title).join('; '),
        })),
        hasPart: lessons
          .filter((l) => !l.locked)
          .map((l) => ({
            '@type': 'LearningResource',
            name: l.title,
            url: absoluteUrl(localizedPath(`/lesson/${l.id}`, lang)),
            isAccessibleForFree: true,
          })),
      }}
    />
  );
}

export default function Page({ params }: Props) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <CourseJsonLd params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <CoursePage params={params} />
      </Suspense>
    </AppShell>
  );
}
