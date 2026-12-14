import { Suspense, type ReactNode } from 'react';
import { AdminShell } from './_ui/AdminShell';

/** Все страницы /admin: меню админки и проверка роли. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}
