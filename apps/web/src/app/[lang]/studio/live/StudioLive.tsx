'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { LiveView } from '@crevo/shared';
import { api, errorText } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { liveAudience, liveWhen } from '../../_live/format';
import s from '../studio.module.css';

/** Эфиры автора: идущий, анонсы и прошедшие. */
export function StudioLive() {
  const t = useT();
  const { me, error: meError } = useMe('/studio/live');
  const [items, setItems] = useState<LiveView[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const isCreator = Boolean(me?.creatorProfile);

  useEffect(() => {
    if (!isCreator) return;
    let cancelled = false;
    api<LiveView[]>('/creators/me/live', { auth: true })
      .then((r) => !cancelled && setItems(r))
      .catch((err: unknown) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, [isCreator]);

  if (meError || error)
    return <div className={f.error}>{errorText(meError ?? error)}</div>;
  if (!me) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile) {
    return (
      <div className={s.empty}>
        <strong>{t('Эфиры доступны авторам')}</strong>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу автора')}
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className={s.head}>
        <div>
          <h1 className={f.title}>{t('Прямые эфиры')}</h1>
          <p className={f.lead}>
            {t(
              'Закрытые эфиры для подписчиков: видео, чат, запись после эфира.',
            )}
          </p>
        </div>
        <Link href="/studio/live/manage" className={s.btn}>
          {t('+ Новый эфир')}
        </Link>
      </div>
      {items === null ? (
        <p className={f.muted} style={{ marginTop: 24 }}>
          {t('Загрузка…')}
        </p>
      ) : items.length === 0 ? (
        <div className={s.empty}>
          <strong>{t('Эфиров ещё не было')}</strong>
          <span>
            {t(
              'Создайте эфир, вставьте ключ в OBS или приложение для стриминга на телефоне и начните трансляцию. Подписчики получат уведомление.',
            )}
          </span>
          <Link href="/studio/live/manage" className={s.btn}>
            {t('Создать первый эфир')}
          </Link>
        </div>
      ) : (
        <div className={s.list}>
          {items.map((l) => (
            <Link
              key={l.id}
              href={`/studio/live/manage?id=${l.id}`}
              className={s.row}
            >
              <span className={s.thumb}>
                {l.status === 'live' ? '●' : l.status === 'ended' ? '■' : '◷'}
              </span>
              <div>
                <div className={s.rowTitle}>{l.title}</div>
                <div className={s.meta}>
                  <span className={l.status === 'live' ? s.badgeLive : s.badge}>
                    {l.status === 'live'
                      ? t('В эфире')
                      : l.status === 'ended'
                        ? t('Закончился')
                        : t('Анонс')}
                  </span>
                  <span className={s.badge}>{liveAudience(l)}</span>
                  <span className={s.badge}>{liveWhen(l)}</span>
                </div>
              </div>
              <span className={f.muted}>{t('Открыть →')}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
