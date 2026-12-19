import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate, type Lang, type LiveView } from '@crevo/shared';
import { langFrom } from '../../../../lib/i18n-server';
import {
  absoluteMediaUrl,
  absoluteUrl,
  getLiveSeo,
  localizedPath,
  NOINDEX,
  pageMeta,
  snippet,
} from '../../../../lib/seo';
import { AppShell } from '../../_watch/AppShell';
import { JsonLd } from '../../_site/JsonLd';
import { LiveWatch } from './LiveWatch';

type Props = { params: Promise<{ lang: string; id: string }> };

/**
 * Анонс и идущий эфир индексируются (название, описание, автор, время): по ним
 * эфир находят и оформляют подписку. Видео и чат гостю закрыты. Закончившийся
 * эфир убираем из поиска: его запись становится обычным постом.
 */
const indexable = (l: LiveView) => l.status !== 'ended';

function liveDescription(lang: Lang, l: LiveView) {
  return (
    snippet(l.description) ||
    (l.status === 'live'
      ? translate(lang, '{0} в прямом эфире на Crevo.', l.creator.displayName)
      : translate(
          lang,
          'Анонс прямого эфира {0} на Crevo.',
          l.creator.displayName,
        ))
  );
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const lang = await langFrom(params);
  const live = await getLiveSeo(id);
  if (!live || !indexable(live)) {
    return {
      title: `${live?.title ?? translate(lang, 'Прямой эфир')} · Crevo`,
      robots: NOINDEX,
    };
  }
  return pageMeta({
    lang,
    path: `/live/${live.id}`,
    title: `${live.title} — ${translate(lang, 'прямой эфир')} ${live.creator.displayName} · Crevo`,
    description: liveDescription(lang, live),
    image: absoluteMediaUrl(live.creator.avatarUrl),
    type: 'video.other',
  });
}

/**
 * schema.org для поиска. Идущий эфир: VideoObject с BroadcastEvent (Google
 * показывает значок «В эфире»). Анонс: онлайн-событие Event с датой начала.
 * Без ссылки на поток (её получает только подписчик).
 */
async function LiveJsonLd({ params }: Props) {
  const { id } = await params;
  const lang = await langFrom(params);
  const l = await getLiveSeo(id);
  if (!l || !indexable(l)) return null;
  const start = l.startedAt ?? l.scheduledAt;
  if (!start) return null;
  const url = absoluteUrl(localizedPath(`/live/${l.id}`, lang));
  const author = {
    '@type': 'Person',
    name: l.creator.displayName,
    url: absoluteUrl(`/@${l.creator.handle}`),
  };
  const image = absoluteMediaUrl(l.creator.avatarUrl) ?? absoluteUrl('/og.jpg');
  const common = {
    '@context': 'https://schema.org',
    url,
    name: l.title,
    description: liveDescription(lang, l),
    inLanguage: lang,
    isAccessibleForFree: !l.locked,
  };
  const data =
    l.status === 'live'
      ? {
          ...common,
          '@type': 'VideoObject',
          thumbnailUrl: image,
          uploadDate: start,
          author,
          publication: {
            '@type': 'BroadcastEvent',
            isLiveBroadcast: true,
            startDate: start,
          },
        }
      : {
          ...common,
          '@type': 'Event',
          image,
          startDate: start,
          eventStatus: 'https://schema.org/EventScheduled',
          eventAttendanceMode: 'https://schema.org/OnlineEventAttendanceMode',
          location: { '@type': 'VirtualLocation', url },
          organizer: author,
          performer: author,
        };
  return <JsonLd data={data} />;
}

export default function LivePage({ params }: Props) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <LiveJsonLd params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <LiveWatch params={params} />
      </Suspense>
    </AppShell>
  );
}
