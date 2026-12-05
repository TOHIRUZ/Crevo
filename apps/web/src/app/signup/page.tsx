import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthShell } from '../_auth/AuthShell';
import { SignupForm } from './SignupForm';

export const metadata: Metadata = { title: 'Регистрация · Crevo' };

export default function SignupPage() {
  return (
    <AuthShell
      sideTitle="Ваш контент стоит того, чтобы за него платили"
      sidePoints={['Ежемесячный доход от подписчиков', 'Видео под DRM-защитой', 'Выплаты на карту Uzcard и Humo']}
    >
      <Suspense>
        <SignupForm />
      </Suspense>
    </AuthShell>
  );
}
