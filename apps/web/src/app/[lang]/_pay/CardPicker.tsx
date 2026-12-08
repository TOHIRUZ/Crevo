'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { addCardSchema } from '@crevo/shared';
import {
  api,
  type CardProvider,
  errorText,
  type PaymentMethod,
  providerNames,
  type ProviderInfo,
} from '../../../lib/api';
import { useT } from '../../../lib/i18n';
import s from '../_auth/form.module.css';
import c from './pay.module.css';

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

/**
 * Выбор карты для оплаты на сайте: сохранённые карты или новая UzCard/Humo
 * через Payme или Click с подтверждением кодом из SMS.
 * Сообщает выбранную карту (null, пока карта не выбрана) и тестовый ли режим у провайдеров.
 */
export function CardPicker({
  onChange,
}: {
  onChange: (cardId: string | null, info: { isTest: boolean }) => void;
}) {
  const t = useT();
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [cards, setCards] = useState<PaymentMethod[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [provider, setProvider] = useState<CardProvider>('payme');
  const [number, setNumber] = useState('');
  const [expire, setExpire] = useState('');
  const [pending, setPending] = useState<PaymentMethod | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<ProviderInfo[]>('/payments/providers'),
      api<PaymentMethod[]>('/me/payment-methods', { auth: true }),
    ])
      .then(([p, m]) => {
        if (cancelled) return;
        setProviders(p);
        setCards(m);
        setSelected(m[0]?.id ?? null);
        if (p[0] && !p.some((x) => x.provider === 'payme'))
          setProvider(p[0].provider);
      })
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  const isTest = providers.some((p) => !p.live);
  useEffect(() => {
    onChange(selected, { isTest });
  }, [selected, isTest, onChange]);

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
      setPending(card);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      const card = await api<PaymentMethod>(
        `/me/payment-methods/${pending.id}/verify`,
        { body: { code: code.trim() }, auth: true },
      );
      setCards((list) => [card, ...(list ?? [])]);
      setSelected(card.id);
      setNumber('');
      setExpire('');
      setPending(null);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!pending) return;
    setError(null);
    try {
      await api(`/me/payment-methods/${pending.id}/resend`, {
        method: 'POST',
        auth: true,
      });
    } catch (err) {
      setError(errorText(err));
    }
  }

  if (cards === null)
    return error ? (
      <div className={s.error}>{error}</div>
    ) : (
      <p className={s.muted}>{t('Загрузка…')}</p>
    );

  if (pending) {
    return (
      <form className={s.form} onSubmit={verify}>
        <p className={s.lead} style={{ margin: 0 }}>
          {t(
            '{0} отправил код на номер {1}.',
            providerNames[pending.provider],
            pending.phoneMask ?? t('телефона, привязанный к карте'),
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
        {pending.provider === 'payme' && (
          <button type="button" className={s.secondary} onClick={resend}>
            {t('Отправить код ещё раз')}
          </button>
        )}
        <button
          type="button"
          className={s.secondary}
          onClick={() => setPending(null)}
        >
          {t('Изменить данные карты')}
        </button>
      </form>
    );
  }

  return (
    <>
      <div className={s.form}>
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
              className={`${c.option} ${selected === null ? c.optionActive : ''}`}
            >
              <input
                type="radio"
                name="card"
                checked={selected === null}
                onChange={() => setSelected(null)}
              />
              {t('Новая карта UzCard или Humo')}
            </label>
          </div>
        </div>
      </div>

      {selected === null && (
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
      )}
    </>
  );
}

/** Плашка тестового режима: деньги не списываются. */
export function TestModeNote() {
  const t = useT();
  return (
    <div className={c.test}>
      {t(
        'Тестовый режим: деньги не списываются. Подойдёт любой номер карты, код из SMS 666666. Карта, оканчивающаяся на 0002, имитирует отказ банка.',
      )}
    </div>
  );
}
