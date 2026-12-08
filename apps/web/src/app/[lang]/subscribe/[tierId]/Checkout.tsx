'use client';

import { useT, fmtDate } from '../../../../lib/i18n';
import Link from 'next/link';
import { use, useCallback, useEffect, useState, type FormEvent } from 'react';
import { addCardSchema, type CheckoutQuote } from '@crevo/shared';
import {
  api,
  creatorPath,
  ApiRequestError,
  errorText,
  formatSum,
  providerNames,
  type CardProvider,
  type PaymentMethod,
  type PaymentResult,
  type ProviderInfo,
  type PublicTier,
} from '../../../../lib/api';
import s from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { resetSession } from '../../_watch/session';
import c from './checkout.module.css';

const NEW_CARD = 'new';
const POLL_MS = 2000;
const POLL_TRIES = 15;

/** Цифры номера карты группами по 4. */
const formatCardNumber = (v: string) =>
  v
    .replace(/\D/g, '')
    .slice(0, 16)
    .replace(/(\d{4})(?=\d)/g, '$1 ');

/** ММ/ГГ. */
const formatExpire = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Step =
  | { kind: 'choose' }
  | { kind: 'code'; card: PaymentMethod }
  | { kind: 'paying' }
  | { kind: 'pending' }
  | { kind: 'done'; result: PaymentResult };

export function Checkout({ params }: { params: Promise<{ tierId: string }> }) {
  const t = useT();
  const { tierId } = use(params);
  const { me, error: meError } = useMe(`/subscribe/${tierId}`);
  const [tier, setTier] = useState<PublicTier | null>(null);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [cards, setCards] = useState<PaymentMethod[]>([]);
  const [loadError, setLoadError] = useState<unknown>(null);

  const [selected, setSelected] = useState<string>(NEW_CARD);
  const [provider, setProvider] = useState<CardProvider>('payme');
  const [number, setNumber] = useState('');
  const [expire, setExpire] = useState('');
  const [code, setCode] = useState('');
  const [agree, setAgree] = useState(false);
  const [step, setStep] = useState<Step>({ kind: 'choose' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    Promise.all([
      api<PublicTier>(`/tiers/${tierId}`),
      api<ProviderInfo[]>('/payments/providers'),
      api<PaymentMethod[]>('/me/payment-methods', { auth: true }),
      api<CheckoutQuote>(`/tiers/${tierId}/quote`, { auth: true }),
    ])
      .then(([t, p, m, q]) => {
        if (cancelled) return;
        setTier(t);
        setQuote(q);
        setProviders(p);
        setCards(m);
        if (m[0]) setSelected(m[0].id);
        if (p[0] && !p.some((x) => x.provider === 'payme'))
          setProvider(p[0].provider);
      })
      .catch((err: unknown) => !cancelled && setLoadError(err));
    return () => {
      cancelled = true;
    };
  }, [me, tierId]);

  const isTest = providers.some((p) => !p.live);

  async function addCard(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = addCardSchema.safeParse({ provider, number, expire });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      setError(
        field === 'expire'
          ? t('Срок действия карты в формате ММ/ГГ.')
          : t('Номер карты: 16 цифр.'),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const card = await api<PaymentMethod>('/me/payment-methods', {
        body: { provider, number, expire },
        auth: true,
      });
      setCode('');
      setStep({ kind: 'code', card });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== 'code') return;
    setBusy(true);
    setError(null);
    try {
      const card = await api<PaymentMethod>(
        `/me/payment-methods/${step.card.id}/verify`,
        {
          body: { code: code.trim() },
          auth: true,
        },
      );
      setCards((list) => [card, ...list]);
      setSelected(card.id);
      setNumber('');
      setExpire('');
      setStep({ kind: 'choose' });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (step.kind !== 'code') return;
    setError(null);
    try {
      await api(`/me/payment-methods/${step.card.id}/resend`, {
        method: 'POST',
        auth: true,
      });
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function applyPromo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = promoInput.trim();
    if (!code) return;
    setPromoBusy(true);
    setPromoError(null);
    try {
      setQuote(
        await api<CheckoutQuote>(
          `/tiers/${tierId}/quote?promo=${encodeURIComponent(code)}`,
          { auth: true },
        ),
      );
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
      setQuote(
        await api<CheckoutQuote>(`/tiers/${tierId}/quote`, { auth: true }),
      );
    } catch (err) {
      setPromoError(errorText(err));
    }
  }

  const waitForPayment = useCallback(async (paymentId: string) => {
    for (let i = 0; i < POLL_TRIES; i++) {
      await sleep(POLL_MS);
      const res = await api<PaymentResult>(`/payments/${paymentId}`, {
        auth: true,
      });
      if (res.payment?.status !== 'pending') return res;
    }
    return null;
  }, []);

  async function pay() {
    if (selected === NEW_CARD) return;
    setError(null);
    setStep({ kind: 'paying' });
    try {
      let res = await api<PaymentResult>(`/tiers/${tierId}/subscribe`, {
        body: {
          paymentMethodId: selected,
          ...(quote?.promo ? { promoCode: quote.promo.code } : {}),
        },
        auth: true,
      });
      if (res.payment?.status === 'pending') {
        setStep({ kind: 'pending' });
        const final = await waitForPayment(res.payment.id);
        if (!final) {
          setError(
            t(
              'Платёжная система ещё обрабатывает оплату. Статус подписки появится в кабинете через несколько минут.',
            ),
          );
          setStep({ kind: 'choose' });
          return;
        }
        res = final;
      }
      // Боковое меню покажет нового автора в «Мои авторы».
      resetSession();
      if (res.payment?.status === 'failed') {
        setError(errorText(new ApiRequestError(402, 'payment_failed', '')));
        setStep({ kind: 'choose' });
        return;
      }
      setStep({ kind: 'done', result: res });
    } catch (err) {
      setError(errorText(err));
      setStep({ kind: 'choose' });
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

  if (step.kind === 'done') {
    const end = step.result.subscription
      ? fmtDate(new Date(step.result.subscription.currentPeriodEnd))
      : null;
    return (
      <div className={c.done}>
        <span className={c.doneMark}>✓</span>
        <h1 className={s.title}>{t('Подписка оформлена')}</h1>
        <p className={s.lead}>
          {step.result.payment
            ? t(
                'Тариф «{0}» у {1}. Оплачено {2}.',
                tier.title,
                tier.creator.displayName,
                formatSum(step.result.payment.amountTiyin),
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

  const header = (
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
        {quote?.promo && (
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
      {isTest && (
        <div className={c.test}>
          {t(
            'Тестовый режим: деньги не списываются. Подойдёт любой номер карты, код из SMS 666666. Карта, оканчивающаяся на 0002, имитирует отказ банка.',
          )}
        </div>
      )}
    </>
  );

  if (step.kind === 'code') {
    return (
      <>
        {header}
        <form className={s.form} onSubmit={verify}>
          <p className={s.lead} style={{ margin: 0 }}>
            {t(
              '{0} отправил код на номер {1}.',
              providerNames[step.card.provider],
              step.card.phoneMask ?? 'телефона, привязанный к карте',
            )}
          </p>
          <label className={s.field}>
            <span className={s.label}>{t('Код из SMS')}</span>
            <input
              className={s.input}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              autoFocus
            />
          </label>
          {error && <div className={s.error}>{error}</div>}
          <button className={s.submit} disabled={busy || code.length < 4}>
            {busy ? t('Проверяем…') : t('Подтвердить карту')}
          </button>
          {step.card.provider === 'payme' && (
            <button type="button" className={s.secondary} onClick={resend}>
              {t('Отправить код ещё раз')}
            </button>
          )}
          <button
            type="button"
            className={s.secondary}
            onClick={() => setStep({ kind: 'choose' })}
          >
            {t('Изменить данные карты')}
          </button>
        </form>
      </>
    );
  }

  const paying = step.kind === 'paying' || step.kind === 'pending';

  return (
    <>
      {header}
      <div className={s.form}>
        {quote?.promo ? (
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
        <div className={s.field}>
          <span className={s.label}>{t('Чем оплатить')}</span>
          <div className={c.options}>
            {cards.map((card) => (
              <label
                key={card.id}
                className={`${c.option} ${selected === card.id ? c.optionActive : ''}`}
              >
                <input
                  type="radio"
                  name="card"
                  checked={selected === card.id}
                  onChange={() => setSelected(card.id)}
                />
                {card.cardMask}
                <span className={c.badge}>{providerNames[card.provider]}</span>
              </label>
            ))}
            <label
              className={`${c.option} ${selected === NEW_CARD ? c.optionActive : ''}`}
            >
              <input
                type="radio"
                name="card"
                checked={selected === NEW_CARD}
                onChange={() => setSelected(NEW_CARD)}
              />
              {t('Новая карта UzCard или Humo')}
            </label>
          </div>
        </div>
      </div>

      {selected === NEW_CARD ? (
        <form className={s.form} onSubmit={addCard}>
          <div className={s.field}>
            <span className={s.label}>{t('Платёжная система')}</span>
            <div className={c.providers}>
              {providers.map((p) => (
                <button
                  key={p.provider}
                  type="button"
                  className={`${c.provider} ${provider === p.provider ? c.providerActive : ''}`}
                  onClick={() => setProvider(p.provider)}
                >
                  {providerNames[p.provider]}
                </button>
              ))}
            </div>
          </div>
          <div className={c.row}>
            <label className={s.field}>
              <span className={s.label}>{t('Номер карты')}</span>
              <input
                className={s.input}
                inputMode="numeric"
                autoComplete="cc-number"
                placeholder="8600 0000 0000 0000"
                value={number}
                onChange={(e) => setNumber(formatCardNumber(e.target.value))}
              />
            </label>
            <label className={s.field}>
              <span className={s.label}>{t('Срок')}</span>
              <input
                className={s.input}
                inputMode="numeric"
                autoComplete="cc-exp"
                placeholder={t('ММ/ГГ')}
                value={expire}
                onChange={(e) => setExpire(formatExpire(e.target.value))}
              />
            </label>
          </div>
          <span className={s.hint}>
            {t(
              'Данные карты передаются в {0} и не сохраняются в Crevo. Придёт SMS с кодом подтверждения.',
              providerNames[provider],
            )}
          </span>
          {error && <div className={s.error}>{error}</div>}
          <button
            className={s.submit}
            disabled={busy || providers.length === 0}
          >
            {busy ? t('Отправляем…') : t('Привязать карту')}
          </button>
        </form>
      ) : (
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
            {step.kind === 'pending'
              ? t('Ждём подтверждения банка…')
              : paying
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
