import { titled } from '../../../lib/i18n-server';
import { AppShell } from '../_watch/AppShell';
import { ContinueWatching } from './ContinueWatching';

export const generateMetadata = titled('Продолжить просмотр');

export default function ContinuePage() {
  return (
    <AppShell>
      <ContinueWatching />
    </AppShell>
  );
}
