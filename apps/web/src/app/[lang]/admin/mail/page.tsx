import { titled } from '../../../../lib/i18n-server';
import { MailList } from './MailList';

export const generateMetadata = titled('Почта');

export default function Page() {
  return <MailList />;
}
