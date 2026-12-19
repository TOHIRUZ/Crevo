import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { StudioHomework } from './StudioHomework';

export const generateMetadata = titled('Домашние задания');

export default function StudioHomeworkPage() {
  return (
    <StudioShell>
      <StudioHomework />
    </StudioShell>
  );
}
