import { titled } from '../../../../lib/i18n-server';
import { Comments } from './Comments';

export const generateMetadata = titled('Комментарии');

export default function Page() {
  return <Comments />;
}
