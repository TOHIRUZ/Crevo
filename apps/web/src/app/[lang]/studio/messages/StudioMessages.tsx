'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type {
  BroadcastView,
  MessageSettings,
  SendMessageInput,
} from '@crevo/shared';
import {
  api,
  type CreatorPage,
  type CreatorTier,
  errorText,
  formatSum,
} from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { Composer } from '../../messages/Composer';
import { filesText } from '../../messages/text';
import { formatDate } from '../format';
import s from '../studio.module.css';
import t2 from '../tiers/tiers.module.css';

/** Рассылка подписчикам и кто может писать автору. */
export function StudioMessages() {
  const t = useT();
  const { me, error: meError } = useMe('/studio/messages');
  const [settings, setSettings] = useState<MessageSettings | null>(null);
  const [tiers, setTiers] = useState<CreatorTier[]>([]);
  const [sent, setSent] = useState<BroadcastView[] | null>(null);
  const [minTierId, setMinTierId] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const handle = me?.creatorProfile?.handle;

  const loadSent = useCallback(
    () =>
      api<{ items: BroadcastView[] }>('/creators/me/broadcasts', {
        auth: true,
      }).then((r) => setSent(r.items)),
    [],
  );

  useEffect(() => {
    if (!handle) return;
    let cancelled = false;
    Promise.all([
      api<MessageSettings>('/creators/me/message-settings', { auth: true }),
      api<CreatorPage>(`/creators/${handle}`),
      loadSent(),
    ])
      .then(([st, page]) => {
        if (cancelled) return;
        setSettings(st);
        setTiers(page.tiers);
      })
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [handle, loadSent]);

  if (meError) return <div className={f.error}>{errorText(meError)}</div>;
  if (!me) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile)
    return (
      <div className={s.empty}>
        <strong>{t('Рассылка доступна авторам')}</strong>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу автора')}
        </Link>
      </div>
    );

  async function toggle(acceptMessages: boolean) {
    setError(null);
    try {
      setSettings(
        await api<MessageSettings>('/creators/me/message-settings', {
          method: 'PATCH',
          auth: true,
          body: { acceptMessages },
        }),
      );
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function send(input: SendMessageInput) {
    setNote(null);
    const res = await api<{ sent: number }>('/creators/me/broadcasts', {
      auth: true,
      body: { ...input, minTierId: minTierId || null },
    });
    setNote(t('Отправлено, получателей: {0}', res.sent));
    void loadSent().catch(() => undefined);
  }

  async function remove(b: BroadcastView) {
    if (
      !window.confirm(
        t(
          'Удалить рассылку у подписчиков? У тех, кто её купил, она останется.',
        ),
      )
    )
      return;
    try {
      await api(`/creators/me/broadcasts/${b.id}`, {
        method: 'DELETE',
        auth: true,
      });
      await loadSent();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <>
      <div className={s.head}>
        <div>
          <h1 className={f.title}>{t('Сообщения подписчикам')}</h1>
          <p className={f.lead}>
            {t(
              'Рассылка приходит каждому подписчику в личную переписку. Ответы видите только вы.',
            )}
          </p>
        </div>
        <Link href="/messages" className={s.ghost}>
          {t('Открыть переписки')}
        </Link>
      </div>
      {error && <div className={f.error}>{error}</div>}

      <section className={t2.panel}>
        <h2 className={t2.panelTitle}>{t('Новая рассылка')}</h2>
        <label className={f.field}>
          <span className={f.label}>{t('Кому')}</span>
          <select
            className={f.input}
            value={minTierId}
            onChange={(e) => setMinTierId(e.target.value)}
          >
            <option value="">{t('Всем подписчикам')}</option>
            {tiers.map((x) => (
              <option key={x.id} value={x.id}>
                {t('Тариф «{0}» и выше', x.title)}
              </option>
            ))}
          </select>
        </label>
        <Composer rich wide sendLabel={t('Отправить рассылку')} onSend={send} />
        {note && <p role="status">✓ {note}</p>}
      </section>

      {sent && sent.length > 0 && (
        <section className={t2.panel}>
          <h2 className={t2.panelTitle}>{t('Отправленные')}</h2>
          {sent.map((b) => (
            <div key={b.id} className={t2.tier}>
              <div>
                {b.teaser && <strong>{b.teaser}</strong>}
                <p className={s.clip}>{b.text || filesText(b.mediaCount)}</p>
              </div>
              <div className={s.meta}>
                <span>{formatDate(b.createdAt)}</span>
                <span className={s.badge}>{t('Получили: {0}', b.sent)}</span>
                <span className={s.badge}>{t('Прочитали: {0}', b.read)}</span>
                {b.priceTiyin !== null && (
                  <span className={s.badge}>
                    {t(
                      'Купили: {0} по {1}',
                      b.purchased,
                      formatSum(b.priceTiyin),
                    )}
                  </span>
                )}
                <button
                  type="button"
                  className={t2.link}
                  onClick={() => void remove(b)}
                >
                  {t('Удалить')}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {settings && (
        <section className={t2.panel}>
          <h2 className={t2.panelTitle}>{t('Кто может вам писать')}</h2>
          <label className={f.check}>
            <input
              type="checkbox"
              checked={settings.acceptMessages}
              onChange={(e) => void toggle(e.target.checked)}
            />
            <span>
              {t(
                'Подписчики могут писать мне. Если выключить, вы всё равно сможете писать им.',
              )}
            </span>
          </label>
        </section>
      )}
    </>
  );
}
