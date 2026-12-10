import { titled } from '../../../../lib/i18n-server';
import { Posts } from './Posts';

export const generateMetadata = titled('Посты');

export default function Page() {
  return <Posts />;
}
