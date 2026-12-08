import { titled } from '../../../lib/i18n-server';
import { AppShell } from '../_watch/AppShell';
import { NewVideos } from './NewVideos';

export const generateMetadata = titled('Новое');

export default function NewPage() {
  return (
    <AppShell>
      <NewVideos />
    </AppShell>
  );
}
