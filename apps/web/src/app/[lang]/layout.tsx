import type { Metadata } from 'next';
import { LANGS, translate } from '@crevo/shared';
import { LangProvider } from '../../lib/i18n';
import { langFrom } from '../../lib/i18n-server';
import { DEFAULT_OG_IMAGE, SITE_URL } from '../../lib/seo';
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
    // Относительные адреса в canonical, hreflang и og:image дополняются до https://crevo.uz/...
    metadataBase: SITE_URL,
    applicationName: 'Crevo',
    title: 'Crevo',
    description: translate(
      lang,
      'Эксклюзивные видео, уроки и посты любимых авторов в одной подписке. Оплата картой Uzcard и Humo через Payme и Click. Смотрите на сайте, в телефоне и на Smart TV.',
    ),
    icons: { apple: '/icon.png' },
    openGraph: { siteName: 'Crevo', images: [DEFAULT_OG_IMAGE] },
    twitter: { card: 'summary_large_image' },
    // Подтверждение прав в Google Search Console и Яндекс Вебмастере, если выбран
    // способ «мета-тег» (переменные задаются при сборке). Проще подтвердить через DNS.
    verification: {
      google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
      yandex: process.env.YANDEX_VERIFICATION || undefined,
    },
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
