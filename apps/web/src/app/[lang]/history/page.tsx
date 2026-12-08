import { titled } from '../../../lib/i18n-server';
import { AppShell } from '../_watch/AppShell';
import { History } from './History';

export const generateMetadata = titled('История');

export default function HistoryPage() {
  return (
    <AppShell>
      <History />
    </AppShell>
  );
}
