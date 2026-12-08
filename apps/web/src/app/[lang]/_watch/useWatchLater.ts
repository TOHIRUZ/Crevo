'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, getToken } from '../../../lib/api';

/** Кнопка «Смотреть позже»: переключает сразу, при ошибке возвращает как было. */
export function useWatchLater(postId: string, initial: boolean) {
  const router = useRouter();
  const pathname = usePathname();
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (!getToken()) {
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (busy) return;
    const next = !saved;
    setSaved(next);
    setBusy(true);
    try {
      await api(`/me/watch-later/${postId}`, {
        method: next ? 'PUT' : 'DELETE',
        auth: true,
      });
    } catch {
      setSaved(!next);
    } finally {
      setBusy(false);
    }
  }

  return { saved, toggle };
}
