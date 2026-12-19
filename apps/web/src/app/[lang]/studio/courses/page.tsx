import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { StudioCourses } from './StudioCourses';

export const generateMetadata = titled('Курсы');

export default function StudioCoursesPage() {
  return (
    <StudioShell>
      <StudioCourses />
    </StudioShell>
  );
}
