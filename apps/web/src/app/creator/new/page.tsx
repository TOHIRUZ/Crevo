import type { Metadata } from 'next';
import { AuthShell } from '../../_auth/AuthShell';
import { CreatorForm } from './CreatorForm';

export const metadata: Metadata = { title: 'Новая страница автора · Crevo' };

export default function NewCreatorPage() {
  return (
    <AuthShell
      sideTitle="Ещё один шаг до первых подписчиков"
      sidePoints={['Свой адрес crevo.uz/@имя', 'Тарифы подписки назначаете сами', 'Комиссия платформы 10%']}
    >
      <CreatorForm />
    </AuthShell>
  );
}
