import { titled } from '../../../../lib/i18n-server';
import { Creators } from './Creators';

export const generateMetadata = titled('Авторы');

export default function Page() {
  return <Creators />;
}
