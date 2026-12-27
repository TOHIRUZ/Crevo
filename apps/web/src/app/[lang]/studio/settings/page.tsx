import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { StudioSettings } from './StudioSettings';

export const generateMetadata = titled('Настройка кабинета');

export default function StudioSettingsPage() {
  return (
    <StudioShell>
      <StudioSettings />
    </StudioShell>
  );
}
