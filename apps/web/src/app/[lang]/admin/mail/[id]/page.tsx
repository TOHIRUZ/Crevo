import { Suspense } from 'react';
import { titled } from '../../../../../lib/i18n-server';
import { MailThread } from './MailThread';

export const generateMetadata = titled('Почта');

export default function AdminMailThreadPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <MailThread params={params} />
    </Suspense>
  );
}
