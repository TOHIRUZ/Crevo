import { titled } from '../../../../lib/i18n-server';
import { Audit } from './Audit';

export const generateMetadata = titled('Журнал действий');

export default function Page() {
  return <Audit />;
}
