'use client';

import type { ConversationView } from '@crevo/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, errorText } from '../../../lib/api';
import { useT } from '../../../lib/i18n';

/** «Написать» на странице автора: открывает переписку (или создаёт её). Для подписчиков. */
export function MessageButton({
  creatorId,
  className,
}: {
  creatorId: string;
  className: string;
}) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setBusy(true);
    setError(null);
    try {
      const c = await api<ConversationView>('/conversations', {
        auth: true,
        body: { creatorId },
      });
      router.push(`/messages/${c.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      title={error ?? undefined}
      onClick={() => void open()}
    >
      {error ?? t('✉ Написать')}
    </button>
  );
}
