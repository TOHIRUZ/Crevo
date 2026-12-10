import { titled } from '../../../lib/i18n-server';
import { Dashboard } from './Dashboard';

export const generateMetadata = titled('Аналитика платформы');

export default function AdminPage() {
  return <Dashboard />;
}
