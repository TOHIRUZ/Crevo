import { Suspense } from 'react';
import { titled } from '../../../../lib/i18n-server';
import s from '../../_auth/form.module.css';
import { AuthShell } from '../../_auth/AuthShell';
import { Renew } from './Renew';

export const generateMetadata = titled('Оплата подписки');

export default function RenewPage({
  params,
}: {
  params: Promise<{ subscriptionId: string }>;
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
        <Renew params={params} />
      </Suspense>
    </AuthShell>
  );
}
