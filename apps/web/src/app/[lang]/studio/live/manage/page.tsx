import { Suspense } from 'react';
import { titled } from '../../../../../lib/i18n-server';
import { StudioShell } from '../../StudioShell';
import { LiveManage } from './LiveManage';

export const generateMetadata = titled('Прямой эфир');

/** Новый эфир: /studio/live/manage. Управление: /studio/live/manage?id=<id>. */
export default function LiveManagePage() {
  return (
    <StudioShell>
      <Suspense>
        <LiveManage />
      </Suspense>
    </StudioShell>
  );
}
