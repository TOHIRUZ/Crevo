import { titled } from '../../../lib/i18n-server';
import { AppShell } from '../_watch/AppShell';
import { WatchLater } from './WatchLater';

export const generateMetadata = titled('Смотреть позже');

export default function WatchLaterPage() {
  return (
    <AppShell>
      <WatchLater />
    </AppShell>
  );
}
