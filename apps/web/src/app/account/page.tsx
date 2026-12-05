import type { Metadata } from 'next';
import { AuthShell } from '../_auth/AuthShell';
import { Account } from './Account';

export const metadata: Metadata = { title: 'Кабинет · Crevo' };

export default function AccountPage() {
  return (
    <AuthShell
      sideTitle="Ваш кабинет Crevo"
      sidePoints={['Подписки и платежи', 'Страница автора', 'Настройки аккаунта']}
    >
      <Account />
    </AuthShell>
  );
}
