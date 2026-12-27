import { Suspense } from 'react';
import { titled } from '../../../../../lib/i18n-server';
import s from '../../../_auth/form.module.css';
import { AuthShell } from '../../../_auth/AuthShell';
import { BuyMessage } from './BuyMessage';

export const generateMetadata = titled('Платное сообщение');

export default function BuyMessagePage({
  params,
}: {
  params: Promise<{ messageId: string }>;
}) {
  return (
    <AuthShell
      sideTitle="Личное сообщение от автора"
      sidePoints={[
        'Открывается навсегда, даже если подписка закончится',
        'Карты UzCard и Humo через Payme или Click',
        'Один платёж, без повторных списаний',
      ]}
    >
      <Suspense fallback={<p className={s.muted}>Загрузка…</p>}>
        <BuyMessage params={params} />
      </Suspense>
    </AuthShell>
  );
}
