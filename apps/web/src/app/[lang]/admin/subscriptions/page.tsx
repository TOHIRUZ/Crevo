import { titled } from '../../../../lib/i18n-server';
import { Subscriptions } from './Subscriptions';

export const generateMetadata = titled('Подписки');

export default function Page() {
  return <Subscriptions />;
}
