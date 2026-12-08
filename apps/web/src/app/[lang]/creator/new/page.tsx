import { titled } from '../../../../lib/i18n-server';
import { AuthShell } from '../../_auth/AuthShell';
import { CreatorForm } from './CreatorForm';

export const generateMetadata = titled('Новая страница автора');

export default function NewCreatorPage() {
  return (
    <AuthShell
      sideTitle="Ещё один шаг до первых подписчиков"
      sidePoints={[
        'Свой адрес crevo.uz/@имя',
        'Тарифы подписки назначаете сами',
        'Комиссия платформы 10%',
      ]}
    >
      <CreatorForm />
    </AuthShell>
  );
}
