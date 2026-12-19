import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { StudioLive } from './StudioLive';

export const generateMetadata = titled('Прямые эфиры');

export default function StudioLivePage() {
  return (
    <StudioShell>
      <StudioLive />
    </StudioShell>
  );
}
