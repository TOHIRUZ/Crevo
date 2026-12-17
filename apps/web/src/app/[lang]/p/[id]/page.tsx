import type { Metadata } from 'next';
import { Suspense } from 'react';
import { translate } from '@crevo/shared';
import { langFrom } from '../../../../lib/i18n-server';
import {
  absoluteUrl,
  getPostSeo,
  localizedPath,
  pageMeta,
  postImagePath,
  snippet,
  type SeoPost,
} from '../../../../lib/seo';
import { AppShell } from '../../_watch/AppShell';
import { JsonLd } from '../../_site/JsonLd';
import { Watch } from './Watch';

type Props = { params: Promise<{ lang: string; id: string }> };

/**
 * Описание поста. Данные API получены как гость: у закрытого поста нет текста и
 * файлов, поэтому в превью попадают только заголовок, тизер и обложка.
 */
function postDescription(lang: Parameters<typeof translate>[0], p: SeoPost) {
  return (
    snippet(p.teaser) ||
    (!p.locked ? snippet(p.body) : '') ||
    (p.locked
      ? translate(
          lang,
          '{0}: закрытый пост для подписчиков. Откройте его по подписке на Crevo.',
          p.creator.displayName,
        )
      : translate(
          lang,
          '{0}: новая публикация на Crevo.',
          p.creator.displayName,
        ))
  );
}

/**
 * Текст поста для schema.org: открытый пост отдаёт весь текст (до 5000
 * символов), закрытый только то, что видит гость (тизер или описание).
 */
function postText(lang: Parameters<typeof translate>[0], p: SeoPost) {
  const body = !p.locked ? (p.body ?? '').trim() : '';
  if (body) return body.length > 5000 ? snippet(body, 5000) : body;
  return [p.title, postDescription(lang, p)].filter(Boolean).join('\n\n');
}

const isVideo = (p: SeoPost) => p.mediaCount.video > 0;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const lang = await langFrom(params);
  const post = await getPostSeo(id);
  if (!post) return { title: `${translate(lang, 'Просмотр')} · Crevo` };
  return pageMeta({
    lang,
    path: `/p/${post.id}`,
    title: `${post.title} — ${post.creator.displayName} · Crevo`,
    description: postDescription(lang, post),
    image: post.cover || post.creator.avatarUrl ? postImagePath(post.id) : null,
    type: isVideo(post) ? 'video.other' : 'article',
    publishedTime: post.publishedAt,
  });
}

/** schema.org VideoObject или SocialMediaPosting; закрытый пост помечен как платный. */
async function PostJsonLd({ params }: Props) {
  const { id } = await params;
  const lang = await langFrom(params);
  const p = await getPostSeo(id);
  if (!p) return null;
  const url = absoluteUrl(localizedPath(`/p/${p.id}`, lang));
  const author = {
    '@type': 'Person',
    name: p.creator.displayName,
    url: absoluteUrl(`/@${p.creator.handle}`),
  };
  const image =
    p.cover || p.creator.avatarUrl
      ? absoluteUrl(postImagePath(p.id))
      : undefined;
  const common = {
    '@context': 'https://schema.org',
    url,
    inLanguage: lang,
    description: postDescription(lang, p),
    isAccessibleForFree: !p.locked && p.priceTiyin == null,
    author,
  };
  const data = isVideo(p)
    ? {
        ...common,
        '@type': 'VideoObject',
        name: p.title,
        uploadDate: p.publishedAt,
        thumbnailUrl: image ?? absoluteUrl('/og.jpg'),
        ...(p.videoDurationSec
          ? { duration: `PT${Math.round(p.videoDurationSec)}S` }
          : {}),
      }
    : {
        ...common,
        '@type': 'SocialMediaPosting',
        headline: p.title.slice(0, 110),
        datePublished: p.publishedAt,
        // Google (Форум для обсуждений) требует text, image или video. Даём всегда
        // и текст, и картинку: у закрытого поста текст = тизер/описание, а без
        // обложки и аватара автора берём общую картинку сайта.
        text: postText(lang, p),
        image: image ?? absoluteUrl('/og.jpg'),
        mainEntityOfPage: url,
      };
  return <JsonLd data={data} />;
}

/** Страница просмотра поста: плеер, автор, оценки, описание, комментарии и «Следующее». */
export default function WatchPage({ params }: Props) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <PostJsonLd params={params} />
      </Suspense>
      <Suspense fallback={null}>
        <Watch params={params} />
      </Suspense>
    </AppShell>
  );
}
