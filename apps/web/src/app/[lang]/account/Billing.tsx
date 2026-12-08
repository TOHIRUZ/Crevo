'use client';

import { useT, intlLocale } from '../../../lib/i18n';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  api,
  creatorPath,
  errorText,
  formatSum,
  providerNames,
  type MySubscription,
  type PaymentMethod,
} from '../../../lib/api';
import s from '../_auth/form.module.css';

const statusLabels: Record<MySubscription['status'], string> = {
  active: 'Активна',
  past_due: 'Не удалось списать оплату',
  canceled: 'Отменена',
  expired: 'Закончилась',
};

const date = (iso: string) => new Date(iso).toLocaleDateString(intlLocale());

/** Подписки и привязанные карты в кабинете. */
export function Billing() {
  const t = useT();
  const [subs, setSubs] = useState<MySubscription[] | null>(null);
  const [cards, setCards] = useState<PaymentMethod[]>([]);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = () =>
    Promise.all([
      api<MySubscription[]>('/me/subscriptions', { auth: true }),
      api<PaymentMethod[]>('/me/payment-methods', { auth: true }),
    ]);

  async function load() {
    const [sub, card] = await fetchAll();
    setSubs(sub);
    setCards(card);
  }

  useEffect(() => {
    let cancelled = false;
    fetchAll()
      .then(([sub, card]) => {
        if (cancelled) return;
        setSubs(sub);
        setCards(card);
      })
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  async function act(path: string, method = 'POST') {
    setError(null);
    try {
      await api(path, { method, auth: true });
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  if (!subs) return error ? <div className={s.error}>{error}</div> : null;

  return (
    <>
      {error && (
        <div className={s.error} style={{ marginTop: 24 }}>
          {error}
        </div>
      )}
      <div className={s.box}>
        <strong>{t('Мои подписки')}</strong>
        {subs.length === 0 && (
          <span className={s.muted}>{t('Пока нет подписок.')}</span>
        )}
        {subs.map((sub) => (
          <div key={sub.id} style={{ display: 'grid', gap: 4, paddingTop: 10 }}>
            <span>
              <Link
                href={creatorPath(sub.creator.handle)}
                style={{ fontWeight: 700 }}
              >
                {sub.creator.displayName}
              </Link>
              {t(
                '· {0} · {1} в месяц',
                sub.tier.title,
                formatSum(sub.tier.priceMonthlyTiyin),
              )}
            </span>
            <span className={s.hint}>
              {t(statusLabels[sub.status])}
              {sub.status === 'active' &&
                t(', следующее списание {0}', date(sub.currentPeriodEnd))}
              {sub.status === 'canceled' &&
                t(', доступ до {0}', date(sub.currentPeriodEnd))}
              {sub.paymentMethod?.cardMask &&
                t(' · карта {0}', sub.paymentMethod.cardMask)}
            </span>
            {sub.status === 'active' && (
              <button
                type="button"
                className={s.secondary}
                onClick={() => act(`/subscriptions/${sub.id}/cancel`)}
              >
                {t('Отменить подписку')}
              </button>
            )}
            {sub.status === 'canceled' &&
              new Date(sub.currentPeriodEnd) > new Date() && (
                <button
                  type="button"
                  className={s.secondary}
                  onClick={() => act(`/subscriptions/${sub.id}/resume`)}
                >
                  {t('Возобновить')}
                </button>
              )}
          </div>
        ))}
      </div>
      <div className={s.box}>
        <strong>{t('Карты')}</strong>
        {cards.length === 0 && (
          <span className={s.muted}>
            {t('Карты появятся после первой оплаты.')}
          </span>
        )}
        {cards.map((card) => (
          <div
            key={card.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              paddingTop: 8,
            }}
          >
            <span style={{ flex: 1 }}>
              {card.cardMask}{' '}
              <span className={s.hint}>· {providerNames[card.provider]}</span>
            </span>
            <button
              type="button"
              className={s.secondary}
              style={{ height: 36, padding: '0 14px' }}
              onClick={() => act(`/me/payment-methods/${card.id}`, 'DELETE')}
            >
              {t('Удалить')}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
