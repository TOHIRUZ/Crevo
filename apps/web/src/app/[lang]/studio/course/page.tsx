import { Suspense } from 'react';
import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { CourseEditor } from './CourseEditor';

export const generateMetadata = titled('Курс');

export default function CourseEditorPage() {
  return (
    <StudioShell>
      <Suspense fallback={null}>
        <CourseEditor />
      </Suspense>
    </StudioShell>
  );
}
