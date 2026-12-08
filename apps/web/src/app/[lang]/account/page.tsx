import { titled } from '../../../lib/i18n-server';
import { AuthShell } from '../_auth/AuthShell';
import { Account } from './Account';

export const generateMetadata = titled('Кабинет');

export default function AccountPage() {
  return (
    <AuthShell
      sideTitle="Ваш кабинет Crevo"
      sidePoints={[
        'Подписки и платежи',
        'Страница автора',
        'Настройки аккаунта',
      ]}
    >
      <Account />
    </AuthShell>
  );
}
