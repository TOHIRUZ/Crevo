'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import { MAX_ONE_OFF_TIYIN, MIN_ONE_OFF_TIYIN } from '@crevo/shared';
import {
  api,
  creatorPath,
  type CreatorPage,
  errorText,
  formatSum,
  type PaymentResult,
} from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { OneOffPay } from '../../_pay/OneOffPay';
import c from '../../_pay/pay.module.css';
import s from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { parseSum } from '../../studio/earnings/status';

const PRESETS = [1_000_000, 2_500_000, 5_000_000, 10_000_000];

/** Донат автору: сумма (готовая или своя), сообщение и карта. Только сайт. */
export function Donate({ params }: { params: Promise<{ handle: string }> }) {
  const t = useT();
  const { handle } = use(params);
  const { me, error: meError } = useMe(`/donate/${handle}`);
  const [creator, setCreator] = useState<CreatorPage | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [preset, setPreset] = useState<number | null>(PRESETS[1]);
  const [custom, setCustom] = useState('');
  const [message, setMessage] = useState('');
  const [done, setDone] = useState<PaymentResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<CreatorPage>(`/creators/${handle}`)
      .then((p) => !cancelled && setCreator(p))
      .catch((err: unknown) => !cancelled && setLoadError(err));
    return () => {
      cancelled = true;
    };
  }, [handle]);

  const failure = meError ?? loadError;
  if (failure) return <div className={s.error}>{errorText(failure)}</div>;
  if (!me || !creator) return <p className={s.muted}>{t('Загрузка…')}</p>;

  const customTiyin = parseSum(custom);
  const amount = preset ?? customTiyin;
  const valid =
    amount !== null &&
    amount >= MIN_ONE_OFF_TIYIN &&
    amount <= MAX_ONE_OFF_TIYIN;

  if (done?.payment) {
    return (
      <div className={c.done}>
        <span className={c.doneMark}>♥</span>
        <h1 className={s.title}>{t('Спасибо!')}</h1>
        <p className={s.lead}>
          {t(
            '{0} получит {1}. Автор увидит ваше имя и сообщение.',
            creator.displayName,
            formatSum(done.payment.amountTiyin),
          )}
        </p>
        <div className={s.actions} style={{ width: '100%' }}>
          <Link href={creatorPath(creator.handle)} className={s.linkBtn}>
            {t('Открыть страницу автора')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <h1 className={s.title}>{t('Поддержать автора')}</h1>
      <div className={c.tier}>
        <span className={s.muted}>crevo.uz/@{creator.handle}</span>
        <span className={c.tierTitle}>{creator.displayName}</span>
      </div>

      <div className={s.form}>
        <div className={s.field}>
          <span className={s.label}>{t('Сумма')}</span>
          <div className={c.amounts}>
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                className={`${c.provider} ${preset === p ? c.providerActive : ''}`}
                onClick={() => setPreset(p)}
              >
                {formatSum(p)}
              </button>
            ))}
            <button
              type="button"
              className={`${c.provider} ${preset === null ? c.providerActive : ''}`}
              onClick={() => setPreset(null)}
            >
              {t('Другая')}
            </button>
          </div>
          {preset === null && (
            <input
              className={s.input}
              inputMode="numeric"
              placeholder={t('Сумма в сумах, от 1 000')}
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              autoFocus
            />
          )}
        </div>
      </div>

      <OneOffPay
        url={`/creators/${creator.id}/donate`}
        body={{
          amountTiyin: amount ?? 0,
          ...(message.trim() ? { message: message.trim() } : {}),
        }}
        amountTiyin={valid ? amount : null}
        onDone={setDone}
      >
        <label className={s.field}>
          <span className={s.label}>
            {t('Сообщение автору (необязательно)')}
          </span>
          <textarea
            className={s.input}
            rows={3}
            maxLength={300}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </label>
      </OneOffPay>
    </>
  );
}
