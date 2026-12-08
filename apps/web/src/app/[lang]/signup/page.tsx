import { titled } from '../../../lib/i18n-server';
import { Suspense } from 'react';
import { AuthShell } from '../_auth/AuthShell';
import { SignupForm } from './SignupForm';

export const generateMetadata = titled('Регистрация');

export default function SignupPage() {
  return (
    <AuthShell
      sideTitle="Ваш контент стоит того, чтобы за него платили"
      sidePoints={[
        'Ежемесячный доход от подписчиков',
        'Закрытые видео только для подписчиков',
        'Выплаты на карту Uzcard и Humo',
      ]}
    >
      <Suspense>
        <SignupForm />
      </Suspense>
    </AuthShell>
  );
}
