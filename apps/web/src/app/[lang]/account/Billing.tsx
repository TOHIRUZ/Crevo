'use client';

import { useT, fmtDate } from '../../../lib/i18n';
import { accessUntil, type SubscriptionNotice } from '@crevo/shared';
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
import { returnPath } from '../_watch/SubscriptionNotice';

const statusLabels: Record<MySubscription['status'], string> = {
  active: 'Активна',
  past_due: 'Не удалось списать оплату',
  canceled: 'Отменена',
  expired: 'Закончилась',
};

const date = (iso: string) => fmtDate(new Date(iso));

/** Подписки и привязанные карты в кабинете. */
export function Billing() {
  const t = useT();
  const [subs, setSubs] = useState<MySubscription[] | null>(null);
  const [cards, setCards] = useState<PaymentMethod[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** Скидки на возвращение: id подписки -> процент. */
  const [offers, setOffers] = useState<Record<string, number>>({});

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
    // Без скидок страница полезна и так: их ошибку не показываем.
    api<SubscriptionNotice[]>('/me/subscription-notices', { auth: true })
      .then((list) => {
        if (cancelled) return;
        setOffers(
          Object.fromEntries(
            list.flatMap((n) =>
              n.kind === 'winback' && n.offer
                ? [[n.subscriptionId, n.offer.percentOff]]
                : [],
            ),
          ),
        );
      })
      .catch(() => undefined);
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
              {(sub.status === 'canceled' || sub.status === 'past_due') &&
                t(', доступ до {0}', date(accessUntil(sub)!.toISOString()))}
              {sub.paymentMethod?.cardMask &&
                t(' · карта {0}', sub.paymentMethod.cardMask)}
            </span>
            {sub.status === 'past_due' && (
              <Link href={`/renew/${sub.id}`} className={s.linkBtn}>
                {t('Оплатить {0}', formatSum(sub.renewalTiyin))}
              </Link>
            )}
            {sub.status === 'active' && (
              <Link href={`/renew/${sub.id}`} className={s.secondary}>
                {t('Сменить карту')}
              </Link>
            )}
            {sub.status === 'expired' && (
              <Link
                href={returnPath(sub.tier, sub.creator.handle)}
                className={s.secondary}
              >
                {offers[sub.id]
                  ? t('Вернуться со скидкой {0}%', offers[sub.id])
                  : t('Подписаться снова')}
              </Link>
            )}
            {(sub.status === 'active' || sub.status === 'past_due') && (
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
