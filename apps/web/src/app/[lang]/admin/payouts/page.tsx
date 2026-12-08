import type { Metadata } from 'next';
import { StudioShell } from '../../studio/StudioShell';
import { AdminPayouts } from './AdminPayouts';

export const metadata: Metadata = {
  title: 'Заявки на выплату · Crevo',
  robots: { index: false },
};

export default function AdminPayoutsPage() {
  return (
    <StudioShell>
      <AdminPayouts />
    </StudioShell>
  );
}
