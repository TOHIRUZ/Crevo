import { titled } from '../../../../lib/i18n-server';
import { Suspense } from 'react';
import s from '../../_auth/form.module.css';
import { AuthShell } from '../../_auth/AuthShell';
import { Donate } from './Donate';

export const generateMetadata = titled('Поддержать автора');

export default function DonatePage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  return (
    <AuthShell
      sideTitle="Разовая поддержка автора"
      sidePoints={[
        'Карты UzCard и Humo через Payme или Click',
        'Один платёж, без подписки и повторных списаний',
        'Данные карты хранит платёжная система, не Crevo',
      ]}
    >
      <Suspense fallback={<p className={s.muted}>Загрузка…</p>}>
        <Donate params={params} />
      </Suspense>
    </AuthShell>
  );
}
