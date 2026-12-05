import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Crevo',
  description: 'Подписки на закрытый контент авторов',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
