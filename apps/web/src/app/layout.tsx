import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Crevo',
  description:
    'Crevo: подписки на закрытый контент любимых авторов. Видео, уроки и посты на сайте, в приложениях и на Smart TV.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
