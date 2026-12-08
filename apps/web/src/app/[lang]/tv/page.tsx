import { titled } from '../../../lib/i18n-server';
import { Suspense } from 'react';
import { AuthShell } from '../_auth/AuthShell';
import { TvConnect } from './TvConnect';

export const generateMetadata = titled('Вход на телевизоре');

export default function TvPage() {
  return (
    <AuthShell
      sideTitle="Crevo на большом экране"
      sidePoints={[
        'Android TV и Google TV',
        'Без пароля на пульте: только код',
        'Подписки те же, что на сайте и в телефоне',
      ]}
    >
      <Suspense>
        <TvConnect />
      </Suspense>
    </AuthShell>
  );
}
