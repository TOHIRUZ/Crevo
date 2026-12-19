import { Suspense } from 'react';
import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { LessonEditor } from './LessonEditor';

export const generateMetadata = titled('Урок');

export default function LessonEditorPage() {
  return (
    <StudioShell>
      <Suspense fallback={null}>
        <LessonEditor />
      </Suspense>
    </StudioShell>
  );
}
