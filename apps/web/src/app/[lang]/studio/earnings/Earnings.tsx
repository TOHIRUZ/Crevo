'use client';

import { useT } from '../../../../lib/i18n';
import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import type { EarningsView, PayoutCardView, PayoutView } from '@crevo/shared';
import { api, errorText, formatSum } from '../../../../lib/api';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import s from '../studio.module.css';
import e from './earnings.module.css';
import {
  monthLabel,
  parseSum,
  payoutStatusClass,
  payoutStatusLabels,
  shortDate,
} from './status';

const brandNames = { uzcard: 'Uzcard', humo: 'Humo' } as const;

type Data = {
  earnings: EarningsView;
  cards: PayoutCardView[];
  payouts: PayoutView[];
};

/** Кабинет доходов автора: баланс, карта для выплат, заявка на вывод, история. */
export function Earnings() {
  const t = useT();
  const { me, error: meError } = useMe('/studio/earnings');
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cardNumber, setCardNumber] = useState('');
  const [amount, setAmount] = useState('');
  const [cardId, setCardId] = useState('');
  const isCreator = Boolean(me?.creatorProfile);

  const fetchAll = useCallback(
    () =>
      Promise.all([
        api<EarningsView>('/creators/me/earnings', { auth: true }),
        api<PayoutCardView[]>('/creators/me/payout-cards', { auth: true }),
        api<PayoutView[]>('/creators/me/payouts', { auth: true }),
      ]).then(([earnings, cards, payouts]) => ({ earnings, cards, payouts })),
    [],
  );

  useEffect(() => {
    if (!isCreator) return;
    let cancelled = false;
    fetchAll()
      .then((d) => !cancelled && setData(d))
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [isCreator, fetchAll]);

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setData(await fetchAll());
      if (done) setNotice(done);
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function addCard(ev: FormEvent) {
    ev.preventDefault();
    const ok = await run(
      () =>
        api('/creators/me/payout-cards', {
          body: { number: cardNumber },
          auth: true,
        }),
      t('Карта сохранена.'),
    );
    if (ok) setCardNumber('');
  }

  async function requestPayout(ev: FormEvent) {
    ev.preventDefault();
    const tiyin = parseSum(amount);
    if (!tiyin) return setError(t('Введите сумму в сумах, например 150000.'));
    const card = cardId || data?.cards[0]?.id;
    if (!card) return setError(t('Сначала добавьте карту.'));
    const ok = await run(
      () =>
        api('/creators/me/payouts', {
          body: { amountTiyin: tiyin, payoutCardId: card },
          auth: true,
        }),
      t('Заявка отправлена. Обычно проверяем её в течение рабочего дня.'),
    );
    if (ok) setAmount('');
  }

  if (meError) return <div className={f.error}>{errorText(meError)}</div>;
  if (!me) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile) {
    return (
      <div className={s.empty}>
        <strong>{t('Доходы доступны авторам')}</strong>
        <span>
          {t(
            'Создайте страницу автора, назначьте тарифы, и здесь появятся деньги от подписчиков.',
          )}
        </span>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу автора')}
        </Link>
      </div>
    );
  }
  if (!data)
    return error ? (
      <div className={f.error}>{error}</div>
    ) : (
      <p className={f.muted}>{t('Загрузка…')}</p>
    );

  const { earnings, cards, payouts } = data;
  const { balance, rules } = earnings;
  const open = payouts.find(
    (p) => p.status === 'requested' || p.status === 'processing',
  );
  const canRequest =
    !open &&
    cards.length > 0 &&
    balance.availableTiyin >= rules.minPayoutTiyin &&
    rules.providerLive !== null;

  return (
    <>
      <h1 className={f.title}>{t('Доходы')}</h1>
      <p className={f.lead}>
        {t(
          'Деньги от подписчиков за вычетом комиссии платформы и вывод на карту Uzcard или Humo.',
        )}
      </p>

      <div className={e.stats}>
        <div className={e.main}>
          <span>{t('Доступно к выводу')}</span>
          <strong>{formatSum(balance.availableTiyin)}</strong>
        </div>
        <div className={e.stat}>
          <span>{t('Скоро станет доступно')}</span>
          <strong>{formatSum(balance.pendingTiyin)}</strong>
        </div>
        <div className={e.stat}>
          <span>{t('В заявке на выплату')}</span>
          <strong>{formatSum(balance.inPayoutTiyin)}</strong>
        </div>
        <div className={e.stat}>
          <span>{t('Выплачено всего')}</span>
          <strong>{formatSum(balance.paidOutTiyin)}</strong>
        </div>
      </div>
      <p className={e.rules}>
        {t(
          'Комиссия Crevo {0}% с каждой оплаты. Деньги можно вывести через {1} дн. после оплаты подписчиком. Минимальная выплата {2}.',
          rules.feePercent,
          rules.holdDays,
          formatSum(rules.minPayoutTiyin),
        )}
      </p>

      {error && (
        <div className={f.error} style={{ marginTop: 16 }}>
          {error}
        </div>
      )}
      {notice && <div className={s.notice}>{notice}</div>}

      <section className={e.panel}>
        <div className={e.panelTitle}>{t('Вывести деньги')}</div>
        {rules.providerLive === false && (
          <div className={e.test}>
            {t(
              'Тестовый режим: заявки работают, но настоящие деньги на карту не отправляются.',
            )}
          </div>
        )}
        {rules.providerLive === null && (
          <div className={e.test}>{t('Выплаты пока не подключены.')}</div>
        )}
        {open ? (
          <div className={e.card}>
            <div>
              <strong>{formatSum(open.amountTiyin)}</strong>{' '}
              {t('на {0}', open.cardMask)}
              <small>
                <span className={payoutStatusClass(open.status)}>
                  {t(payoutStatusLabels[open.status])}
                </span>{' '}
                {t('· заявка от {0}', shortDate(open.createdAt))}
              </small>
            </div>
            {open.status === 'requested' && (
              <button
                type="button"
                className={s.ghost}
                disabled={busy}
                onClick={() =>
                  run(
                    () =>
                      api(`/creators/me/payouts/${open.id}/cancel`, {
                        method: 'POST',
                        auth: true,
                      }),
                    t('Заявка отменена, деньги вернулись на баланс.'),
                  )
                }
              >
                {t('Отменить')}
              </button>
            )}
          </div>
        ) : cards.length === 0 ? (
          <p className={f.muted}>
            {t('Добавьте карту ниже, чтобы выводить деньги.')}
          </p>
        ) : (
          <form className={e.inline} onSubmit={requestPayout}>
            <label className={`${f.field} ${e.grow}`}>
              <span className={f.label}>{t('Сумма, сум')}</span>
              <input
                className={f.input}
                inputMode="decimal"
                placeholder={String(balance.availableTiyin / 100)}
                value={amount}
                onChange={(ev) => setAmount(ev.target.value)}
              />
            </label>
            {cards.length > 1 && (
              <label className={f.field}>
                <span className={f.label}>{t('Карта')}</span>
                <select
                  className={s.select}
                  value={cardId || cards[0].id}
                  onChange={(ev) => setCardId(ev.target.value)}
                >
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {brandNames[c.brand]} {c.cardMask}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button
              type="button"
              className={s.ghost}
              onClick={() => setAmount(String(balance.availableTiyin / 100))}
            >
              {t('Всё')}
            </button>
            <button
              type="submit"
              className={s.btn}
              disabled={busy || !canRequest}
            >
              {t('Вывести')}
            </button>
          </form>
        )}
        {!open &&
          cards.length > 0 &&
          balance.availableTiyin < rules.minPayoutTiyin && (
            <p className={f.hint}>
              {t('Вывести можно от {0}.', formatSum(rules.minPayoutTiyin))}
            </p>
          )}
      </section>

      <section className={e.panel}>
        <div className={e.panelTitle}>{t('Карта для выплат')}</div>
        {cards.length > 0 && (
          <div className={e.cards}>
            {cards.map((c) => (
              <div key={c.id} className={e.card}>
                <div>
                  <strong>
                    {brandNames[c.brand]} {c.cardMask}
                  </strong>
                  {c.holderName && <small>{c.holderName}</small>}
                </div>
                <button
                  type="button"
                  className={e.linkish}
                  disabled={busy}
                  onClick={() =>
                    run(
                      () =>
                        api(`/creators/me/payout-cards/${c.id}`, {
                          method: 'DELETE',
                          auth: true,
                        }),
                      t('Карта удалена.'),
                    )
                  }
                >
                  {t('Удалить')}
                </button>
              </div>
            ))}
          </div>
        )}
        <form className={e.inline} onSubmit={addCard}>
          <label className={`${f.field} ${e.grow}`}>
            <span className={f.label}>
              {cards.length
                ? t('Другая карта')
                : t('Номер карты Uzcard или Humo')}
            </span>
            <input
              className={f.input}
              inputMode="numeric"
              autoComplete="cc-number"
              placeholder="8600 0000 0000 0000"
              value={cardNumber}
              onChange={(ev) => setCardNumber(ev.target.value)}
            />
          </label>
          <button
            type="submit"
            className={s.ghost}
            disabled={busy || cardNumber.replace(/\D/g, '').length !== 16}
          >
            {t('Сохранить карту')}
          </button>
        </form>
        <p className={f.hint}>
          {t(
            'Нужен только номер: срок действия и код из SMS не нужны, мы ничего с карты не списываем.',
          )}
        </p>
      </section>

      {payouts.length > 0 && (
        <section className={e.panel}>
          <div className={e.panelTitle}>{t('История выплат')}</div>
          <div className={e.scroll}>
            <table className={e.table}>
              <thead>
                <tr>
                  <th>{t('Дата')}</th>
                  <th>{t('Карта')}</th>
                  <th>{t('Статус')}</th>
                  <th className={e.num}>{t('Сумма')}</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.id}>
                    <td>{shortDate(p.createdAt)}</td>
                    <td>{p.cardMask}</td>
                    <td>
                      <span className={payoutStatusClass(p.status)}>
                        {t(payoutStatusLabels[p.status])}
                      </span>
                      {p.rejectReason && (
                        <div className={f.hint}>{p.rejectReason}</div>
                      )}
                    </td>
                    <td className={e.num}>{formatSum(p.amountTiyin)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className={e.panel}>
        <div className={e.panelTitle}>{t('По месяцам')}</div>
        {earnings.monthly.length === 0 ? (
          <p className={f.muted}>
            {t(
              'Оплат пока не было. Как только подписчик оплатит тариф, доход появится здесь.',
            )}
          </p>
        ) : (
          <div className={e.scroll}>
            <table className={e.table}>
              <thead>
                <tr>
                  <th>{t('Месяц')}</th>
                  <th className={e.num}>{t('Оплат')}</th>
                  <th className={e.num}>{t('Оплачено')}</th>
                  <th className={e.num}>{t('Комиссия')}</th>
                  <th className={e.num}>{t('Ваш доход')}</th>
                </tr>
              </thead>
              <tbody>
                {earnings.monthly.map((m) => (
                  <tr key={m.month}>
                    <td>{monthLabel(m.month)}</td>
                    <td className={e.num}>{m.payments}</td>
                    <td className={e.num}>{formatSum(m.grossTiyin)}</td>
                    <td className={e.num}>−{formatSum(m.feeTiyin)}</td>
                    <td className={e.num}>
                      <strong>{formatSum(m.netTiyin)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {earnings.recent.length > 0 && (
        <section className={e.panel}>
          <div className={e.panelTitle}>{t('Последние оплаты')}</div>
          <div className={e.scroll}>
            <table className={e.table}>
              <thead>
                <tr>
                  <th>{t('Дата')}</th>
                  <th>{t('Подписчик')}</th>
                  <th>{t('За что')}</th>
                  <th className={e.num}>{t('Ваш доход')}</th>
                </tr>
              </thead>
              <tbody>
                {earnings.recent.map((r) => (
                  <tr key={r.id}>
                    <td>{shortDate(r.createdAt)}</td>
                    <td>{r.subscriberName ?? '—'}</td>
                    <td>
                      {r.kind === 'donation'
                        ? t('♥ Донат')
                        : r.kind === 'post_purchase'
                          ? t('Покупка поста «{0}»', r.postTitle ?? '—')
                          : r.kind === 'course_purchase'
                            ? t('Покупка курса «{0}»', r.courseTitle ?? '—')
                            : r.kind === 'message_purchase'
                              ? t('Платное сообщение')
                              : (r.tierTitle ?? '—')}
                      {r.kind === 'renewal' && (
                        <div className={f.hint}>{t('продление')}</div>
                      )}
                      {r.message && <div className={f.hint}>«{r.message}»</div>}
                    </td>
                    <td className={e.num}>
                      {formatSum(r.netTiyin)}
                      {new Date(r.availableAt) > new Date() && (
                        <div className={f.hint}>
                          {t('доступно с {0}', shortDate(r.availableAt))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
