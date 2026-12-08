import type { Metadata } from 'next';
import { translate } from '@crevo/shared';
import { langFrom } from '../../lib/i18n-server';
import { absoluteUrl, localizedPath, pageMeta } from '../../lib/seo';
import { Home } from './_home/Home';
import { JsonLd } from './_site/JsonLd';

export async function generateMetadata({
  params,
}: PageProps<'/[lang]'>): Promise<Metadata> {
  const lang = await langFrom(params);
  return pageMeta({
    lang,
    path: '/',
    title: translate(lang, 'Crevo — подписки на закрытый контент авторов'),
    description: translate(
      lang,
      'Crevo: подписки на закрытый контент любимых авторов. Видео, уроки и посты на сайте, в приложениях и на Smart TV.',
    ),
  });
}

export default async function HomePage({ params }: PageProps<'/[lang]'>) {
  const lang = await langFrom(params);
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'Organization',
              '@id': `${absoluteUrl('/')}#org`,
              name: 'Crevo',
              url: absoluteUrl('/'),
              logo: absoluteUrl('/icon.png'),
            },
            {
              '@type': 'WebSite',
              '@id': `${absoluteUrl('/')}#site`,
              name: 'Crevo',
              url: absoluteUrl(localizedPath('/', lang)),
              inLanguage: lang,
              publisher: { '@id': `${absoluteUrl('/')}#org` },
              potentialAction: {
                '@type': 'SearchAction',
                target: `${absoluteUrl('/browse')}?q={search_term_string}`,
                'query-input': 'required name=search_term_string',
              },
            },
          ],
        }}
      />
      <Home />
    </>
  );
}
