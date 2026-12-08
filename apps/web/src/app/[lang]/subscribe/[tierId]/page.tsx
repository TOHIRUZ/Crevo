import { titled } from '../../../../lib/i18n-server';
import { Suspense } from 'react';
import s from '../../_auth/form.module.css';
import { AuthShell } from '../../_auth/AuthShell';
import { Checkout } from './Checkout';

export const generateMetadata = titled('Оформление подписки');

export default function SubscribePage({
  params,
}: {
  params: Promise<{ tierId: string }>;
}) {
  return (
    <AuthShell
      sideTitle="Подписка с ежемесячной оплатой"
      sidePoints={[
        'Карты UzCard и Humo через Payme или Click',
        'Списание раз в месяц, отменить можно в любой момент',
        'Данные карты хранит платёжная система, не Crevo',
      ]}
    >
      <Suspense fallback={<p className={s.muted}>Загрузка…</p>}>
        <Checkout params={params} />
      </Suspense>
    </AuthShell>
  );
}
