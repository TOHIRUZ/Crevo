import { titled } from '../../../../lib/i18n-server';
import { Payments } from './Payments';

export const generateMetadata = titled('Платежи');

export default function Page() {
  return <Payments />;
}
