import { titled } from '../../../../lib/i18n-server';
import { AdminPayouts } from './AdminPayouts';

export const generateMetadata = titled('Заявки на выплату');

export default function AdminPayoutsPage() {
  return <AdminPayouts />;
}
