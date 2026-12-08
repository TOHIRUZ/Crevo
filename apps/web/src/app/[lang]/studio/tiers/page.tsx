import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { Tiers } from './Tiers';

export const generateMetadata = titled('Тарифы и промокоды');

export default function TiersPage() {
  return (
    <StudioShell>
      <Tiers />
    </StudioShell>
  );
}
