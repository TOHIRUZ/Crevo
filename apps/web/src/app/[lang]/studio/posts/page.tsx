import { titled } from '../../../../lib/i18n-server';
import { StudioShell } from '../StudioShell';
import { StudioPosts } from './StudioPosts';

export const generateMetadata = titled('Публикации');

export default function StudioPostsPage() {
  return (
    <StudioShell>
      <StudioPosts />
    </StudioShell>
  );
}
