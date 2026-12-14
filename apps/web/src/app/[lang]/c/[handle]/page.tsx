import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate } from '@crevo/shared';
import { langFrom } from '../../../../lib/i18n-server';
import {
  absoluteMediaUrl,
  absoluteUrl,
  formatSumText,
  getCreatorSeo,
  localizedPath,
  normalizeHandle,
  pageMeta,
  snippet,
} from '../../../../lib/seo';
import { AppShell } from '../../_watch/AppShell';
import { JsonLd } from '../../_site/JsonLd';
import { CreatorView } from './CreatorView';

type Props = { params: Promise<{ lang: string; handle: string }> };

/** Описание автора для поиска и превью: «о себе» и цена подписки (без закрытых постов). */
function creatorDescription(
  lang: Parameters<typeof translate>[0],
  c: NonNullable<Awaited<ReturnType<typeof getCreatorSeo>>>,
) {
  const prices = c.tiers.map((t) => t.priceMonthlyTiyin).filter((p) => p > 0);
  const from = prices.length
    ? translate(
        lang,
        'Подписка — от {0} в месяц.',
        formatSumText(lang, Math.min(...prices)),
      )
    : '';
  const about =
    snippet(c.bio, 120) ||
    translate(
      lang,
      '{0}: эксклюзивные видео, фото и посты по подписке. Смотрите на сайте, в приложении и на Smart TV.',
      c.displayName,
    );
  return snippet(`${about} ${from}`);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle: raw } = await params;
  const lang = await langFrom(params);
  const creator = await getCreatorSeo(normalizeHandle(raw));
  if (!creator) {
    return { title: `${translate(lang, 'Страница автора')} · Crevo` };
  }
  return pageMeta({
    lang,
    path: `/@${creator.handle}`,
    title: translate(
      lang,
      '{0} (@{1}) — эксклюзив на Crevo',
      creator.displayName,
      creator.handle,
    ),
    description: creatorDescription(lang, creator),
    image:
      absoluteMediaUrl(creator.coverUrl) ?? absoluteMediaUrl(creator.avatarUrl),
    type: 'profile',
  });
}

/** schema.org ProfilePage: имя, ручка, «о себе», аватар. */
async function CreatorJsonLd({ params }: Props) {
  const { handle: raw } = await params;
  const lang = await langFrom(params);
  const c = await getCreatorSeo(normalizeHandle(raw));
  if (!c) return null;
  const url = absoluteUrl(localizedPath(`/@${c.handle}`, lang));
  return (
    <JsonLd
      data={{
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        url,
        inLanguage: lang,
        mainEntity: {
          '@type': 'Person',
          name: c.displayName,
          alternateName: `@${c.handle}`,
          identifier: c.id,
          description: c.bio || undefined,
          image: absoluteMediaUrl(c.avatarUrl) ?? undefined,
          url,
          interactionStatistic: {
            '@type': 'InteractionCounter',
            interactionType: 'https://schema.org/FollowAction',
            userInteractionCount: c.subscriberCount,
          },
        },
      }}
    />
  );
}

/** Публичная страница автора: crevo.uz/@handle (rewrite в src/proxy.ts). */
export default function CreatorPage({ params }: Props) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <CreatorJsonLd params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <CreatorView params={params} />
      </Suspense>
    </AppShell>
  );
}
