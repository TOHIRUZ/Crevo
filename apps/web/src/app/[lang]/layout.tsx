import type { Metadata } from 'next';
import { LANGS, translate } from '@crevo/shared';
import { LangProvider } from '../../lib/i18n';
import { langFrom } from '../../lib/i18n-server';
import '../globals.css';

/** Обе языковые версии собираются заранее; какую показать, решает proxy.ts по cookie. */
export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: LayoutProps<'/[lang]'>): Promise<Metadata> {
  const lang = await langFrom(params);
  return {
    title: 'Crevo',
    description: translate(
      lang,
      'Crevo: подписки на закрытый контент любимых авторов. Видео, уроки и посты на сайте, в приложениях и на Smart TV.',
    ),
  };
}

export default async function RootLayout({
  children,
  params,
}: LayoutProps<'/[lang]'>) {
  const lang = await langFrom(params);
  return (
    <html lang={lang}>
      <body>
        <LangProvider lang={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
