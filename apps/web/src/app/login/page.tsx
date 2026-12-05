import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthShell } from '../_auth/AuthShell';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Вход · Crevo' };

export default function LoginPage() {
  return (
    <AuthShell
      sideTitle="Закрытый контент любимых авторов"
      sidePoints={['Видео, уроки и посты только для подписчиков', 'Сайт, iPhone, Android и Smart TV', 'Отмена подписки в один клик']}
    >
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
