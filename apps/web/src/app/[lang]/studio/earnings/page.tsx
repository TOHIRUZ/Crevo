import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { Earnings } from './Earnings';

export const generateMetadata = titled('Доходы');

export default function EarningsPage() {
  return (
    <StudioShell>
      <Earnings />
    </StudioShell>
  );
}
