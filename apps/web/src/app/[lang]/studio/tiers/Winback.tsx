'use client';

import type { SetWinbackInput, WinbackSettings } from '@crevo/shared';
import { WINBACK_AFTER_DAYS, WINBACK_WINDOW_DAYS } from '@crevo/shared';
import { type FormEvent, useEffect, useState } from 'react';
import { api, errorText } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import s from '../studio.module.css';
import x from './tiers.module.css';

/** Скидка тем, кто отписался: включение, размер и сколько человек вернулись. */
export function Winback() {
  const t = useT();
  const [data, setData] = useState<WinbackSettings | null>(null);
  const [percentOff, setPercentOff] = useState('30');
  const [months, setMonths] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<WinbackSettings>('/creators/me/winback', { auth: true })
      .then((d) => {
        if (cancelled) return;
        setData(d);
        if (d.offer) {
          setPercentOff(String(d.offer.percentOff));
          setMonths(String(d.offer.months));
        }
      })
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  async function save(body: SetWinbackInput, done: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setData(
        await api<WinbackSettings>('/creators/me/winback', {
          method: 'PUT',
          body,
          auth: true,
        }),
      );
      setNotice(done);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const pct = Number(percentOff);
    if (!Number.isInteger(pct) || pct < 5 || pct > 90) {
      setNotice(null);
      return setError(t('Скидка от 5 до 90%.'));
    }
    void save(
      { enabled: true, percentOff: pct, months: Number(months) },
      t('Скидка ушедшим включена.'),
    );
  }

  const offer = data?.offer;
  const changed =
    !offer ||
    String(offer.percentOff) !== percentOff ||
    String(offer.months) !== months;
  return (
    <section className={x.panel}>
      <h2 className={x.panelTitle}>{t('Скидка ушедшим подписчикам')}</h2>
      <p className={f.hint}>
        {t(
          'Через {0} дня после окончания подписки человек увидит на сайте предложение вернуться со скидкой. Оно действует {1} дней и доступно каждому один раз. Скидка вычитается из вашего дохода.',
          WINBACK_AFTER_DAYS,
          WINBACK_WINDOW_DAYS,
        )}
      </p>
      {data && (
        <form className={x.tier} onSubmit={submit}>
          <div className={x.grid}>
            <label className={f.field}>
              <span className={f.label}>{t('Скидка, %')}</span>
              <input
                className={f.input}
                inputMode="numeric"
                value={percentOff}
                onChange={(e) =>
                  setPercentOff(e.target.value.replace(/\D/g, ''))
                }
              />
            </label>
            <label className={f.field}>
              <span className={f.label}>{t('Сколько месяцев')}</span>
              <select
                className={f.input}
                value={months}
                onChange={(e) => setMonths(e.target.value)}
              >
                {[1, 2, 3, 6, 12].map((m) => (
                  <option key={m} value={m}>
                    {m === 1 ? t('Первый месяц') : t('{0} мес.', m)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <span className={f.muted}>
            {offer
              ? t(
                  'Включена. Сейчас доступна ушедшим: {0}. Вернулись со скидкой: {1}.',
                  data.eligible,
                  data.returned,
                )
              : t(
                  'Выключена. Ушедших, кому её можно предложить сейчас: {0}.',
                  data.eligible,
                )}
          </span>
          <div className={x.rowActions}>
            {offer && (
              <button
                type="button"
                className={x.link}
                disabled={busy}
                onClick={() =>
                  void save({ enabled: false }, t('Скидка ушедшим выключена.'))
                }
              >
                {t('Выключить')}
              </button>
            )}
            <button className={s.btn} disabled={busy || !changed}>
              {offer ? t('Сохранить') : t('Включить')}
            </button>
          </div>
        </form>
      )}
      {error && <div className={f.error}>{error}</div>}
      {notice && <div className={s.notice}>{notice}</div>}
    </section>
  );
}
