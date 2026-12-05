import type { Metadata } from 'next';
import { StudioShell } from '../StudioShell';
import { Earnings } from './Earnings';

export const metadata: Metadata = { title: 'Доходы · Crevo' };

export default function EarningsPage() {
  return (
    <StudioShell>
      <Earnings />
    </StudioShell>
  );
}
