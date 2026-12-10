import { titled } from '../../../../lib/i18n-server';
import { Users } from './Users';

export const generateMetadata = titled('Пользователи');

export default function AdminUsersPage() {
  return <Users />;
}
