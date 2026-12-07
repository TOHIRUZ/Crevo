import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthShell } from '../_auth/AuthShell';
import { TvConnect } from './TvConnect';

export const metadata: Metadata = { title: 'Вход на телевизоре · Crevo' };

export default function TvPage() {
  return (
    <AuthShell
      sideTitle="Crevo на большом экране"
      sidePoints={['Android TV и Google TV', 'Без пароля на пульте: только код', 'Подписки те же, что на сайте и в телефоне']}
    >
      <Suspense>
        <TvConnect />
      </Suspense>
    </AuthShell>
  );
}
