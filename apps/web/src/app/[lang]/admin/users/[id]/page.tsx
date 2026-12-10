import { Suspense } from 'react';
import { titled } from '../../../../../lib/i18n-server';
import { UserCard } from './UserCard';

export const generateMetadata = titled('Пользователь');

export default function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={null}>
      <UserCard params={params} />
    </Suspense>
  );
}
