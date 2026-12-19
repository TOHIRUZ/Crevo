'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { LiveView } from '@crevo/shared';
import { api, getToken } from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import { Avatar } from '../_site/Avatar';
import { gradientFor } from '../_watch/format';
import { liveAudience, liveWhen, viewersText } from './format';
import s from './live.module.css';

export type LiveLists = { live: LiveView[]; upcoming: LiveView[] };

/** Идущие эфиры и анонсы (все авторы или один: creator = handle). Обновляется раз в минуту. */
export function useLiveLists(creator?: string, ready = true) {
  const [lists, setLists] = useState<LiveLists | null>(null);
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    const load = () =>
      api<LiveLists>(
        `/live${creator ? `?creator=${encodeURIComponent(creator)}` : ''}`,
        { auth: Boolean(getToken()) },
      )
        .then((r) => !cancelled && setLists(r))
        .catch(() => undefined);
    void load();
    const timer = setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [creator, ready]);
  return lists;
}

export function LiveCard({ live }: { live: LiveView }) {
  const t = useT();
  return (
    <Link href={`/live/${live.id}`} className={s.card}>
      <span
        className={s.cardThumb}
        style={{ background: gradientFor(live.id) }}
      >
        <Avatar
          name={live.creator.displayName}
          url={live.creator.avatarUrl}
          size={56}
        />
        {live.status === 'live' ? (
          <span className={s.cardBadge}>
            <i /> {t('В ЭФИРЕ')}
          </span>
        ) : (
          <span className={s.cardSoon}>{t('Анонс')}</span>
        )}
        {live.locked && <span className={s.cardLock}>🔒</span>}
      </span>
      <span className={s.cardTitle}>{live.title}</span>
      <span className={s.cardMeta}>{live.creator.displayName}</span>
      <span className={s.cardMeta}>
        {live.status === 'live' && live.viewers > 0
          ? `${viewersText(live.viewers)} · ${liveAudience(live)}`
          : live.status === 'live'
            ? liveAudience(live)
            : liveWhen(live)}
      </span>
    </Link>
  );
}

/** Ряд «Сейчас в эфире» для главной и страницы автора. Пустой список не показывается. */
export function LiveRow({
  lists,
  title,
  withUpcoming,
}: {
  lists: LiveLists | null;
  title: string;
  withUpcoming?: boolean;
}) {
  const items = lists
    ? [...lists.live, ...(withUpcoming ? lists.upcoming : [])]
    : [];
  if (!items.length) return null;
  return (
    <section className={s.row}>
      <h2 className={s.rowTitle}>
        <span className={s.dot} /> {title}
      </h2>
      <div className={s.cards}>
        {items.map((l) => (
          <LiveCard key={l.id} live={l} />
        ))}
      </div>
    </section>
  );
}
