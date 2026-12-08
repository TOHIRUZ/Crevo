import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { Analytics } from './Analytics';

export const generateMetadata = titled('Аналитика');

export default function AnalyticsPage() {
  return (
    <StudioShell>
      <Analytics />
    </StudioShell>
  );
}
