import { useState } from 'react';
import { api } from './api';

/** «Смотреть позже»: переключаем сразу, при ошибке возвращаем как было. */
export function useWatchLater(postId: string, initial: boolean) {
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (busy) return;
    const next = !saved;
    setSaved(next);
    setBusy(true);
    try {
      await api(`/me/watch-later/${postId}`, {
        method: next ? 'PUT' : 'DELETE',
      });
    } catch {
      setSaved(!next);
    } finally {
      setBusy(false);
    }
  }
  return { saved, toggle };
}
