import { Suspense } from 'react';
import { titled } from '../../../../../lib/i18n-server';
import s from '../../../_auth/form.module.css';
import { AuthShell } from '../../../_auth/AuthShell';
import { BuyCourse } from './BuyCourse';

export const generateMetadata = titled('Покупка курса');

export default function BuyCoursePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AuthShell
      sideTitle="Курс навсегда"
      sidePoints={[
        'Все уроки открываются сразу: на сайте, в приложении и на ТВ',
        'Карты UzCard и Humo через Payme или Click',
        'Один платёж, без повторных списаний',
      ]}
    >
      <Suspense fallback={<p className={s.muted}>Загрузка…</p>}>
        <BuyCourse params={params} />
      </Suspense>
    </AuthShell>
  );
}
