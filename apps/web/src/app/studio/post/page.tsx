import type { Metadata } from 'next';
import { Suspense } from 'react';
import { StudioShell } from '../StudioShell';
import { PostEditor } from './PostEditor';

export const metadata: Metadata = { title: 'Пост · Crevo' };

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
