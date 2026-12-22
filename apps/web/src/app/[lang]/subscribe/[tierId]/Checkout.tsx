'use client';

import Link from 'next/link';
import { use, useCallback, useEffect, useState, type FormEvent } from 'react';
import type { CheckoutQuote } from '@crevo/shared';
import {
  api,
  creatorPath,
  errorText,
  formatSum,
  type PaymentResult,
  type PublicTier,
} from '../../../../lib/api';
import { fmtDate, useT } from '../../../../lib/i18n';
import { CardPicker, TestModeNote } from '../../_pay/CardPicker';
import { payAndWait } from '../../_pay/pay';
import c from '../../_pay/pay.module.css';
import s from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { resetSession } from '../../_watch/session';

/** Оформление подписки на тариф: пробный период, промокод, карта и согласие на ежемесячное списание. */
export function Checkout({ params }: { params: Promise<{ tierId: string }> }) {
  const t = useT();
  const { tierId } = use(params);
  const { me, error: meError } = useMe(`/subscribe/${tierId}`);
  const [tier, setTier] = useState<PublicTier | null>(null);
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [cardId, setCardId] = useState<string | null>(null);
  const [isTest, setIsTest] = useState(false);
  const [agree, setAgree] = useState(false);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState<PaymentResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    Promise.all([
      api<PublicTier>(`/tiers/${tierId}`),
      api<CheckoutQuote>(`/tiers/${tierId}/quote`, { auth: true }),
    ])
      .then(([tr, q]) => {
        if (cancelled) return;
        setTier(tr);
        setQuote(q);
      })
      .catch((err: unknown) => !cancelled && setLoadError(err));
    return () => {
      cancelled = true;
    };
  }, [me, tierId]);

  const onCard = useCallback((id: string | null, info: { isTest: boolean }) => {
    setCardId(id);
    setIsTest(info.isTest);
  }, []);

  async function loadQuote(promo?: string) {
    const q = promo ? `?promo=${encodeURIComponent(promo)}` : '';
    setQuote(
      await api<CheckoutQuote>(`/tiers/${tierId}/quote${q}`, { auth: true }),
    );
  }

  async function applyPromo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = promoInput.trim();
    if (!code) return;
    setPromoBusy(true);
    setPromoError(null);
    try {
      await loadQuote(code);
    } catch (err) {
      setPromoError(errorText(err));
    } finally {
      setPromoBusy(false);
    }
  }

  async function dropPromo() {
    setPromoInput('');
    setPromoError(null);
    try {
      await loadQuote();
    } catch (err) {
      setPromoError(errorText(err));
    }
  }

  async function pay() {
    if (!cardId) return;
    setError(null);
    setPaying(true);
    try {
      const res = await payAndWait(`/tiers/${tierId}/subscribe`, {
        paymentMethodId: cardId,
        ...(quote?.promo
          ? quote.promo.code
            ? { promoCode: quote.promo.code }
            : { winback: true }
          : {}),
      });
      if (!res) {
        setError(
          t(
            'Платёжная система ещё обрабатывает оплату. Статус подписки появится в кабинете через несколько минут.',
          ),
        );
        return;
      }
      // Боковое меню покажет нового автора в «Мои авторы».
      resetSession();
      setDone(res);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPaying(false);
    }
  }

  const failure = meError ?? loadError;
  if (failure) return <div className={s.error}>{errorText(failure)}</div>;
  if (!me || !tier) return <p className={s.muted}>{t('Загрузка…')}</p>;

  const price = formatSum(tier.priceMonthlyTiyin);
  const trialDays = quote?.trialDays ?? 0;
  const first = formatSum(quote?.firstChargeTiyin ?? tier.priceMonthlyTiyin);
  const firstAt = quote
    ? fmtDate(quote.firstChargeAt, { day: 'numeric', month: 'long' })
    : '';

  if (done) {
    const end = done.subscription
      ? fmtDate(done.subscription.currentPeriodEnd, {
          day: 'numeric',
          month: 'long',
        })
      : null;
    return (
      <div className={c.done}>
        <span className={c.doneMark}>✓</span>
        <h1 className={s.title}>{t('Подписка оформлена')}</h1>
        <p className={s.lead}>
          {done.payment
            ? t(
                'Тариф «{0}» у {1}. Оплачено {2}.',
                tier.title,
                tier.creator.displayName,
                formatSum(done.payment.amountTiyin),
              )
            : t(
                'Тариф «{0}» у {1}. Пробный период бесплатно.',
                tier.title,
                tier.creator.displayName,
              )}{' '}
          {end && t('Следующее списание {0}.', end)}
        </p>
        <div className={s.actions} style={{ width: '100%' }}>
          <Link href={creatorPath(tier.creator.handle)} className={s.linkBtn}>
            {t('Открыть страницу автора')}
          </Link>
          <Link href="/feed" className={s.secondary}>
            {t('Перейти в ленту')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <h1 className={s.title}>{t('Оформление подписки')}</h1>
      <div className={c.tier}>
        <span className={s.muted}>
          {tier.creator.displayName} · crevo.uz/@{tier.creator.handle}
        </span>
        <span className={c.tierTitle}>{tier.title}</span>
        <span className={c.price}>
          {price} <small>{t('в месяц')}</small>
        </span>
        {trialDays > 0 && (
          <span className={c.offer}>
            {t('{0} дней бесплатно, потом {1} в месяц', trialDays, first)}
          </span>
        )}
        {quote?.promo && quote.promo.code === null && (
          <span className={c.offer}>
            {quote.promo.months > 1
              ? t(
                  'С возвращением! Скидка {0}% на {1} мес., {2} вместо {3}',
                  quote.promo.percentOff,
                  quote.promo.months,
                  first,
                  price,
                )
              : t(
                  'С возвращением! Скидка {0}% на первый месяц, {1} вместо {2}',
                  quote.promo.percentOff,
                  first,
                  price,
                )}
          </span>
        )}
        {quote?.promo?.code && (
          <span className={c.offer}>
            {quote.promo.months > 1
              ? t(
                  'Промокод {0}: −{1}% на {2} мес., {3} вместо {4}',
                  quote.promo.code,
                  quote.promo.percentOff,
                  quote.promo.months,
                  first,
                  price,
                )
              : t(
                  'Промокод {0}: −{1}% на первый месяц, {2} вместо {3}',
                  quote.promo.code,
                  quote.promo.percentOff,
                  first,
                  price,
                )}
          </span>
        )}
      </div>
      {isTest && <TestModeNote />}

      <div className={s.form}>
        {quote?.promo?.code ? (
          <div className={c.promoApplied}>
            <span>{t('Промокод {0} применён', quote.promo.code)}</span>
            <button
              type="button"
              className={c.promoDrop}
              onClick={() => void dropPromo()}
            >
              {t('Убрать')}
            </button>
          </div>
        ) : (
          <form className={c.promo} onSubmit={applyPromo}>
            <input
              className={s.input}
              placeholder={t('Промокод')}
              value={promoInput}
              autoCapitalize="characters"
              onChange={(e) => setPromoInput(e.target.value)}
            />
            <button
              className={s.secondary}
              disabled={promoBusy || !promoInput.trim()}
            >
              {t('Применить')}
            </button>
          </form>
        )}
        {promoError && <div className={s.error}>{promoError}</div>}
      </div>

      <CardPicker onChange={onCard} />

      {cardId && (
        <div className={s.form}>
          <label className={s.check}>
            <input
              type="checkbox"
              checked={agree}
              onChange={(e) => setAgree(e.target.checked)}
            />
            <span>
              {trialDays > 0
                ? t(
                    'Сегодня ничего не списываем. {0} спишем {1} с выбранной карты, дальше каждый месяц. Отмените до этой даты, и списания не будет.',
                    firstAt,
                    first,
                  )
                : quote?.promo
                  ? t(
                      'Согласен на ежемесячное списание с выбранной карты: {0}, пока действует скидка, потом {1}. Подписку можно отменить в кабинете в любой момент.',
                      first,
                      price,
                    )
                  : t(
                      'Согласен на ежемесячное списание {0} с выбранной карты. Подписку можно отменить в кабинете в любой момент.',
                      price,
                    )}
            </span>
          </label>
          {error && <div className={s.error}>{error}</div>}
          <button
            className={s.submit}
            disabled={!agree || paying}
            onClick={pay}
          >
            {paying
              ? t('Оплачиваем…')
              : trialDays > 0
                ? t('Начать бесплатно')
                : t('Оплатить {0}', first)}
          </button>
        </div>
      )}
    </>
  );
}
