'use client';

import { accessUntil } from '@crevo/shared';
import Link from 'next/link';
import { use, useCallback, useEffect, useState } from 'react';
import {
  api,
  creatorPath,
  errorText,
  formatSum,
  type MySubscription,
} from '../../../../lib/api';
import { fmtDate, useT } from '../../../../lib/i18n';
import { CardPicker, TestModeNote } from '../../_pay/CardPicker';
import { payAndWait } from '../../_pay/pay';
import c from '../../_pay/pay.module.css';
import s from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { resetSession } from '../../_watch/session';

const day = (d: Date | string) => fmtDate(d, { day: 'numeric', month: 'long' });

/**
 * Карта для уже оформленной подписки. Если продление не прошло, списываем сразу;
 * если подписка действует, только меняем карту для следующих списаний.
 */
export function Renew({
  params,
}: {
  params: Promise<{ subscriptionId: string }>;
}) {
  const t = useT();
  const { subscriptionId } = use(params);
  const { me, error: meError } = useMe(`/renew/${subscriptionId}`);
  const [sub, setSub] = useState<MySubscription | null>(null);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [isTest, setIsTest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    api<MySubscription[]>('/me/subscriptions', { auth: true })
      .then((list) => {
        if (cancelled) return;
        const found = list.find((x) => x.id === subscriptionId);
        if (found) setSub(found);
        else setMissing(true);
      })
      .catch((err: unknown) => !cancelled && setLoadError(err));
    return () => {
      cancelled = true;
    };
  }, [me, subscriptionId]);

  const onCard = useCallback((id: string | null, info: { isTest: boolean }) => {
    setCardId(id);
    setIsTest(info.isTest);
  }, []);

  const failure = meError ?? loadError;
  if (failure) return <div className={s.error}>{errorText(failure)}</div>;
  if (missing)
    return <div className={s.error}>{t('Подписка не найдена.')}</div>;
  if (!me || !sub) return <p className={s.muted}>{t('Загрузка…')}</p>;

  const owed = sub.status === 'past_due';
  const price = formatSum(sub.renewalTiyin);

  async function submit() {
    if (!cardId) return;
    setBusy(true);
    setError(null);
    try {
      if (owed) {
        const res = await payAndWait(`/subscriptions/${subscriptionId}/retry`, {
          paymentMethodId: cardId,
        });
        if (!res) {
          setError(
            t(
              'Платёжная система ещё обрабатывает оплату. Статус подписки появится в кабинете через несколько минут.',
            ),
          );
          return;
        }
        resetSession();
        setDone(
          res.subscription
            ? t(
                'Оплачено {0}. Следующее списание {1}.',
                formatSum(res.payment?.amountTiyin ?? 0),
                day(res.subscription.currentPeriodEnd),
              )
            : '',
        );
      } else {
        await api(`/subscriptions/${subscriptionId}/payment-method`, {
          body: { paymentMethodId: cardId },
          auth: true,
        });
        setDone(t('Следующие списания пойдут с выбранной карты.'));
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (done !== null)
    return (
      <div className={c.done}>
        <span className={c.doneMark}>✓</span>
        <h1 className={s.title}>
          {owed ? t('Подписка продлена') : t('Карта изменена')}
        </h1>
        <p className={s.lead}>{done}</p>
        <div className={s.actions} style={{ width: '100%' }}>
          <Link href={creatorPath(sub.creator.handle)} className={s.linkBtn}>
            {t('Открыть страницу автора')}
          </Link>
          <Link href="/account" className={s.secondary}>
            {t('Мои подписки')}
          </Link>
        </div>
      </div>
    );

  if (sub.status === 'expired')
    return (
      <>
        <h1 className={s.title}>{t('Подписка закончилась')}</h1>
        <div className={s.actions}>
          <Link
            href={`${creatorPath(sub.creator.handle)}#tiers`}
            className={s.linkBtn}
          >
            {t('Подписаться снова')}
          </Link>
        </div>
      </>
    );

  const until = accessUntil(sub);
  return (
    <>
      <h1 className={s.title}>
        {owed ? t('Оплата подписки') : t('Карта для подписки')}
      </h1>
      {owed && until && (
        <p className={s.lead}>
          {t(
            'Продление не прошло. Доступ открыт до {0}: оплатите этой или другой картой.',
            day(until),
          )}
        </p>
      )}
      <div className={c.tier}>
        <span className={s.muted}>
          {sub.creator.displayName} · crevo.uz/@{sub.creator.handle}
        </span>
        <span className={c.tierTitle}>{sub.tier.title}</span>
        <span className={c.price}>
          {price}{' '}
          <small>{owed ? t('к оплате') : t('следующее списание')}</small>
        </span>
      </div>
      {isTest && <TestModeNote />}
      <CardPicker onChange={onCard} />
      {cardId && (
        <div className={s.form}>
          <span className={s.hint}>
            {t(
              'С этой карты будем списывать и дальше, раз в месяц. Подписку можно отменить в кабинете в любой момент.',
            )}
          </span>
          {error && <div className={s.error}>{error}</div>}
          <button className={s.submit} disabled={busy} onClick={submit}>
            {busy
              ? owed
                ? t('Оплачиваем…')
                : t('Сохраняем…')
              : owed
                ? t('Оплатить {0}', price)
                : t('Сохранить карту')}
          </button>
        </div>
      )}
    </>
  );
}
