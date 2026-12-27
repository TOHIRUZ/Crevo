import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { StudioMessages } from './StudioMessages';

export const generateMetadata = titled('Сообщения подписчикам');

export default function StudioMessagesPage() {
  return (
    <StudioShell>
      <StudioMessages />
    </StudioShell>
  );
}
