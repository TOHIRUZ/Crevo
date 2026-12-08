import { titled } from '../../../../lib/i18n-server';
import { Suspense } from 'react';
import { StudioShell } from '../StudioShell';
import { PostEditor } from './PostEditor';

export const generateMetadata = titled('Пост');

/** Новый пост: /studio/post. Изменение: /studio/post?id=<id>. */
export default function PostPage() {
  return (
    <StudioShell>
      <Suspense>
        <PostEditor />
      </Suspense>
    </StudioShell>
  );
}
