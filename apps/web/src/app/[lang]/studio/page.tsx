import { titled } from '../../../lib/i18n-server';
import { StudioHome } from './StudioHome';
import { StudioShell } from './StudioShell';

export const generateMetadata = titled('Кабинет автора');

export default function StudioPage() {
  return (
    <StudioShell>
      <StudioHome />
    </StudioShell>
  );
}
