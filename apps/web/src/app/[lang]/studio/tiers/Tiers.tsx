'use client';

import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import type { PromoCodeView } from '@crevo/shared';
import {
  api,
  type CreatorPage,
  type CreatorTier,
  errorText,
  formatSum,
} from '../../../../lib/api';
import { fmtDate, useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import { parseSum } from '../earnings/status';
import s from '../studio.module.css';
import x from './tiers.module.css';
import { Winback } from './Winback';

const TRIAL_OPTIONS = [0, 3, 7, 14, 30];

/** Кабинет автора: тарифы подписки (с пробным периодом) и промокоды. Только сайт: в приложении цен нет. */
export function Tiers() {
  const t = useT();
  const { me, error: meError } = useMe('/studio/tiers');
  const handle = me?.creatorProfile?.handle;
  const [tiers, setTiers] = useState<CreatorTier[] | null>(null);
  const [promos, setPromos] = useState<PromoCodeView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchAll = useCallback(
    () =>
      Promise.all([
        api<CreatorPage>(`/creators/${handle}`),
        api<PromoCodeView[]>('/creators/me/promo-codes', { auth: true }),
      ]),
    [handle],
  );
  const apply = ([page, codes]: [CreatorPage, PromoCodeView[]]) => {
    setTiers(page.tiers);
    setPromos(codes);
  };
  const load = async () => apply(await fetchAll());

  useEffect(() => {
    if (!handle) return;
    let cancelled = false;
    fetchAll()
      .then((d) => !cancelled && apply(d))
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [handle, fetchAll]);

  async function run(action: () => Promise<unknown>, done: string) {
    setError(null);
    setNotice(null);
    try {
      await action();
      await load();
      setNotice(done);
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    }
  }

  if (meError) return <div className={f.error}>{errorText(meError)}</div>;
  if (!me) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile) {
    return (
      <div className={s.empty}>
        <strong>{t('Тарифы доступны авторам')}</strong>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу автора')}
        </Link>
      </div>
    );
  }

  return (
    <>
      <h1 className={f.title}>{t('Тарифы и промокоды')}</h1>
      <p className={f.lead}>
        {t(
          'Цены подписки, пробный период для новых подписчиков и промокоды со скидкой. Оформить подписку можно только на сайте.',
        )}
      </p>
      {error && <div className={f.error}>{error}</div>}
      {notice && <div className={s.notice}>{notice}</div>}

      <section className={x.panel}>
        <h2 className={x.panelTitle}>{t('Тарифы')}</h2>
        {tiers === null ? (
          <p className={f.muted}>{t('Загрузка…')}</p>
        ) : (
          <>
            {tiers.length === 0 && (
              <p className={f.muted}>
                {t(
                  'Тарифов пока нет. Создайте первый, чтобы на вас могли подписаться.',
                )}
              </p>
            )}
            {tiers.map((tier) => (
              <TierRow key={tier.id} tier={tier} run={run} />
            ))}
            <NewTier
              nextLevel={Math.max(0, ...tiers.map((x) => x.level)) + 1}
              run={run}
            />
          </>
        )}
      </section>

      <section className={x.panel}>
        <h2 className={x.panelTitle}>{t('Промокоды')}</h2>
        <p className={f.hint}>
          {t(
            'Скидка от 5 до 90% на первые платежи. Подписчик вводит код при оформлении на сайте, каждый может воспользоваться кодом один раз.',
          )}
        </p>
        {promos.length > 0 && (
          <table className={x.table}>
            <thead>
              <tr>
                <th>{t('Код')}</th>
                <th>{t('Скидка')}</th>
                <th>{t('Тариф')}</th>
                <th>{t('Использован')}</th>
                <th>{t('Действует до')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {promos.map((p) => (
                <tr key={p.id} className={p.disabled ? x.off : undefined}>
                  <td>
                    <code className={x.code}>{p.code}</code>
                  </td>
                  <td>
                    {p.months > 1
                      ? t('−{0}% на {1} мес.', p.percentOff, p.months)
                      : t('−{0}% на первый месяц', p.percentOff)}
                  </td>
                  <td>{p.tier?.title ?? t('Любой')}</td>
                  <td>
                    {p.maxRedemptions
                      ? t('{0} из {1}', p.redeemedCount, p.maxRedemptions)
                      : p.redeemedCount}
                  </td>
                  <td>
                    {p.expiresAt
                      ? fmtDate(p.expiresAt, {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                      : t('Без срока')}
                  </td>
                  <td>
                    <button
                      type="button"
                      className={x.link}
                      onClick={() =>
                        void run(
                          () =>
                            api(`/creators/me/promo-codes/${p.id}`, {
                              method: 'PATCH',
                              body: { disabled: !p.disabled },
                              auth: true,
                            }),
                          p.disabled
                            ? t('Промокод {0} снова действует.', p.code)
                            : t('Промокод {0} отключён.', p.code),
                        )
                      }
                    >
                      {p.disabled ? t('Включить') : t('Отключить')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <NewPromo tiers={tiers ?? []} run={run} />
      </section>

      <Winback />
    </>
  );
}

type Run = (action: () => Promise<unknown>, done: string) => Promise<boolean>;

function TrialSelect({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  const t = useT();
  return (
    <select
      className={f.input}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    >
      {TRIAL_OPTIONS.map((d) => (
        <option key={d} value={d}>
          {d === 0 ? t('Без пробного периода') : t('{0} дней бесплатно', d)}
        </option>
      ))}
    </select>
  );
}

function TierRow({ tier, run }: { tier: CreatorTier; run: Run }) {
  const t = useT();
  const [title, setTitle] = useState(tier.title);
  const [description, setDescription] = useState(tier.description);
  const [trialDays, setTrialDays] = useState(tier.trialDays);
  const [archiving, setArchiving] = useState(false);
  const changed =
    title.trim() !== tier.title ||
    description !== tier.description ||
    trialDays !== tier.trialDays;

  function save(e: FormEvent) {
    e.preventDefault();
    void run(
      () =>
        api(`/tiers/${tier.id}`, {
          method: 'PATCH',
          body: { title: title.trim(), description, trialDays },
          auth: true,
        }),
      t('Тариф «{0}» сохранён.', title.trim()),
    );
  }

  return (
    <form className={x.tier} onSubmit={save}>
      <div className={x.tierHead}>
        <strong>{formatSum(tier.priceMonthlyTiyin)}</strong>
        <span className={f.muted}>
          {t('в месяц · уровень {0}', tier.level)}
        </span>
      </div>
      <div className={x.grid}>
        <label className={f.field}>
          <span className={f.label}>{t('Название')}</span>
          <input
            className={f.input}
            value={title}
            maxLength={80}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label className={f.field}>
          <span className={f.label}>{t('Пробный период')}</span>
          <TrialSelect value={trialDays} onChange={setTrialDays} />
        </label>
      </div>
      <label className={f.field}>
        <span className={f.label}>{t('Что входит')}</span>
        <textarea
          className={f.input}
          rows={2}
          value={description}
          maxLength={2000}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <div className={x.rowActions}>
        {archiving ? (
          <>
            <span className={f.muted}>
              {t(
                'Новые подписчики не смогут его выбрать, у нынешних подписка продолжится.',
              )}
            </span>
            <button
              type="button"
              className={s.danger}
              onClick={() =>
                void run(
                  () =>
                    api(`/tiers/${tier.id}`, {
                      method: 'PATCH',
                      body: { isArchived: true },
                      auth: true,
                    }),
                  t('Тариф «{0}» в архиве.', tier.title),
                )
              }
            >
              {t('В архив')}
            </button>
            <button
              type="button"
              className={s.ghost}
              onClick={() => setArchiving(false)}
            >
              {t('Отмена')}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={x.link}
              onClick={() => setArchiving(true)}
            >
              {t('Убрать в архив')}
            </button>
            <button className={s.btn} disabled={!changed || !title.trim()}>
              {t('Сохранить')}
            </button>
          </>
        )}
      </div>
    </form>
  );
}

function NewTier({ nextLevel, run }: { nextLevel: number; run: Run }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [description, setDescription] = useState('');
  const [trialDays, setTrialDays] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const tiyin = parseSum(price);
    if (!title.trim()) return setError(t('Добавьте название.'));
    if (!tiyin || tiyin < 100) return setError(t('Укажите цену в сумах.'));
    const ok = await run(
      () =>
        api('/creators/me/tiers', {
          body: {
            title: title.trim(),
            priceMonthlyTiyin: tiyin,
            level: nextLevel,
            description,
            trialDays,
          },
          auth: true,
        }),
      t('Тариф «{0}» создан.', title.trim()),
    );
    if (ok) {
      setOpen(false);
      setTitle('');
      setPrice('');
      setDescription('');
      setTrialDays(0);
    }
  }

  if (!open)
    return (
      <button type="button" className={s.ghost} onClick={() => setOpen(true)}>
        {t('+ Новый тариф')}
      </button>
    );
  return (
    <form className={x.tier} onSubmit={create}>
      <div className={x.grid}>
        <label className={f.field}>
          <span className={f.label}>{t('Название')}</span>
          <input
            className={f.input}
            value={title}
            maxLength={80}
            placeholder={t('Например, «Поддержка»')}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
          />
        </label>
        <label className={f.field}>
          <span className={f.label}>{t('Цена в месяц, сум')}</span>
          <input
            className={f.input}
            inputMode="numeric"
            value={price}
            placeholder="30 000"
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <label className={f.field}>
          <span className={f.label}>{t('Пробный период')}</span>
          <TrialSelect value={trialDays} onChange={setTrialDays} />
        </label>
      </div>
      <label className={f.field}>
        <span className={f.label}>{t('Что входит')}</span>
        <textarea
          className={f.input}
          rows={2}
          value={description}
          maxLength={2000}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <span className={f.hint}>
        {t(
          'Цену после создания изменить нельзя: на неё оформлены подписки. Тариф дороже открывает посты всех тарифов дешевле.',
        )}
      </span>
      {error && <div className={f.error}>{error}</div>}
      <div className={x.rowActions}>
        <button
          type="button"
          className={s.ghost}
          onClick={() => setOpen(false)}
        >
          {t('Отмена')}
        </button>
        <button className={s.btn}>{t('Создать тариф')}</button>
      </div>
    </form>
  );
}

function NewPromo({ tiers, run }: { tiers: CreatorTier[]; run: Run }) {
  const t = useT();
  const [code, setCode] = useState('');
  const [percentOff, setPercentOff] = useState('20');
  const [months, setMonths] = useState('1');
  const [tierId, setTierId] = useState('');
  const [max, setMax] = useState('');
  const [expires, setExpires] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const pct = Number(percentOff);
    if (!/^[A-Za-z0-9_-]{3,20}$/.test(code.trim()))
      return setError(
        t('Код: от 3 до 20 символов, латиница, цифры, дефис и подчёркивание.'),
      );
    if (!Number.isInteger(pct) || pct < 5 || pct > 90)
      return setError(t('Скидка от 5 до 90%.'));
    const ok = await run(
      () =>
        api('/creators/me/promo-codes', {
          body: {
            code: code.trim(),
            percentOff: pct,
            months: Number(months),
            tierId: tierId || null,
            maxRedemptions: max ? Number(max) : null,
            // Код действует до конца выбранного дня.
            expiresAt: expires
              ? new Date(`${expires}T23:59:59`).toISOString()
              : null,
          },
          auth: true,
        }),
      t('Промокод {0} создан.', code.trim().toUpperCase()),
    );
    if (ok) {
      setCode('');
      setMax('');
      setExpires('');
    }
  }

  return (
    <form className={x.tier} onSubmit={create}>
      <div className={x.grid}>
        <label className={f.field}>
          <span className={f.label}>{t('Код')}</span>
          <input
            className={`${f.input} ${x.upper}`}
            value={code}
            maxLength={20}
            placeholder="VESNA20"
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <label className={f.field}>
          <span className={f.label}>{t('Скидка, %')}</span>
          <input
            className={f.input}
            inputMode="numeric"
            value={percentOff}
            onChange={(e) => setPercentOff(e.target.value.replace(/\D/g, ''))}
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
        <label className={f.field}>
          <span className={f.label}>{t('Тариф')}</span>
          <select
            className={f.input}
            value={tierId}
            onChange={(e) => setTierId(e.target.value)}
          >
            <option value="">{t('Любой')}</option>
            {tiers.map((tier) => (
              <option key={tier.id} value={tier.id}>
                {tier.title}
              </option>
            ))}
          </select>
        </label>
        <label className={f.field}>
          <span className={f.label}>{t('Сколько раз (необязательно)')}</span>
          <input
            className={f.input}
            inputMode="numeric"
            value={max}
            placeholder={t('Без ограничений')}
            onChange={(e) => setMax(e.target.value.replace(/\D/g, ''))}
          />
        </label>
        <label className={f.field}>
          <span className={f.label}>{t('Действует до (необязательно)')}</span>
          <input
            className={f.input}
            type="date"
            value={expires}
            onChange={(e) => setExpires(e.target.value)}
          />
        </label>
      </div>
      {error && <div className={f.error}>{error}</div>}
      <div className={x.rowActions}>
        <button className={s.btn} disabled={!code.trim()}>
          {t('Создать промокод')}
        </button>
      </div>
    </form>
  );
}
