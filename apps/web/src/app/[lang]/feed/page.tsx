import { titled } from '../../../lib/i18n-server';
import { AppShell } from '../_watch/AppShell';
import { Feed } from './Feed';

export const generateMetadata = titled('Подписки');

export default function FeedPage() {
  return (
    <AppShell>
      <Feed />
    </AppShell>
  );
}
