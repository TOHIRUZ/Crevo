import { titled } from '../../../../lib/i18n-server';
import { Suspense } from 'react';
import s from '../../_auth/form.module.css';
import { AuthShell } from '../../_auth/AuthShell';
import { BuyPost } from './BuyPost';

export const generateMetadata = titled('Покупка поста');

export default function BuyPostPage({
  params,
}: {
  params: Promise<{ postId: string }>;
}) {
  return (
    <AuthShell
      sideTitle="Один пост без подписки"
      sidePoints={[
        'Пост открывается навсегда: на сайте, в приложении и на ТВ',
        'Карты UzCard и Humo через Payme или Click',
        'Один платёж, без повторных списаний',
      ]}
    >
      <Suspense fallback={<p className={s.muted}>Загрузка…</p>}>
        <BuyPost params={params} />
      </Suspense>
    </AuthShell>
  );
}
