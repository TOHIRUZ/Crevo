import type { Metadata } from 'next';
import { StudioHome } from './StudioHome';
import { StudioShell } from './StudioShell';

export const metadata: Metadata = { title: 'Публикации · Crevo' };

export default function StudioPage() {
  return (
    <StudioShell>
      <StudioHome />
    </StudioShell>
  );
}
