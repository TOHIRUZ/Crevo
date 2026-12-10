import { titled } from '../../../../lib/i18n-server';
import { Reports } from './Reports';

export const generateMetadata = titled('Жалобы');

export default function Page() {
  return <Reports />;
}
