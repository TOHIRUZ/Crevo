'use client';

import { useT } from '../../../../lib/i18n';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { PayoutStatus, PayoutView } from '@crevo/shared';
import { api, creatorPath, errorText, formatSum } from '../../../../lib/api';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import s from '../../studio/studio.module.css';
import e from '../../studio/earnings/earnings.module.css';
import {
  payoutStatusClass,
  payoutStatusLabels,
  shortDate,
} from '../../studio/earnings/status';

type AdminPayout = PayoutView & {
  holderName: string | null;
  provider: string | null;
  providerPayoutId: string | null;
  creator: { id: string; handle: string; displayName: string; email: string };
};

const tabs: { status: PayoutStatus | ''; label: string }[] = [
  { status: 'requested', label: 'Ждут проверки' },
  { status: 'processing', label: 'Отправляются' },
  { status: 'paid', label: 'Выплачены' },
  { status: 'failed', label: 'Не прошли' },
  { status: '', label: 'Все' },
];

/** Админ: проверка заявок авторов на выплату. */
export function AdminPayouts() {
  const t = useT();
  const { me, error: meError } = useMe('/admin/payouts');
  const [status, setStatus] = useState<PayoutStatus | ''>('requested');
  const [rows, setRows] = useState<AdminPayout[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const isAdmin = me?.user.role === 'admin';

  const fetchRows = useCallback(
    (st: PayoutStatus | '') =>
      api<AdminPayout[]>(`/admin/payouts${st ? `?status=${st}` : ''}`, {
        auth: true,
      }),
    [],
  );

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    fetchRows(status)
      .then((r) => !cancelled && setRows(r))
      .catch((err: unknown) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [isAdmin, status, fetchRows]);

  async function act(p: AdminPayout, action: 'approve' | 'reject') {
    let body: { reason: string } | undefined;
    if (
      action === 'approve' &&
      !window.confirm(
        t(
          'Отправить {0} на {1} ({2})?',
          formatSum(p.amountTiyin),
          p.cardMask,
          p.holderName ?? 'имя неизвестно',
        ),
      )
    )
      return;
    if (action === 'reject') {
      const reason = window.prompt(t('Причина отказа (её увидит автор):'));
      if (!reason?.trim()) return;
      body = { reason: reason.trim() };
    }
    setBusy(p.id);
    setError(null);
    try {
      await api(`/admin/payouts/${p.id}/${action}`, {
        method: 'POST',
        body,
        auth: true,
      });
      setRows(await fetchRows(status));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  if (meError) return <div className={f.error}>{errorText(meError)}</div>;
  if (!me) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!isAdmin)
    return (
      <div className={f.error}>{t('Раздел только для администраторов.')}</div>
    );

  return (
    <>
      <h1 className={f.title}>{t('Заявки на выплату')}</h1>
      <p className={f.lead}>
        {t(
          'Сверьте имя держателя карты с автором, затем одобрите: деньги сразу уйдут через платёжную систему.',
        )}
      </p>

      <div className={s.meta} style={{ marginTop: 20, fontSize: 15 }}>
        {tabs.map((x) => (
          <button
            key={x.label}
            type="button"
            className={x.status === status ? s.btn : s.ghost}
            style={{ height: 38 }}
            onClick={() => {
              setRows(null);
              setStatus(x.status);
            }}
          >
            {t(x.label)}
          </button>
        ))}
      </div>

      {error && (
        <div className={f.error} style={{ marginTop: 16 }}>
          {error}
        </div>
      )}

      <section className={e.panel}>
        {rows === null ? (
          <p className={f.muted}>{t('Загрузка…')}</p>
        ) : rows.length === 0 ? (
          <p className={f.muted}>{t('Заявок нет.')}</p>
        ) : (
          <div className={e.scroll}>
            <table className={e.table}>
              <thead>
                <tr>
                  <th>{t('Дата')}</th>
                  <th>{t('Автор')}</th>
                  <th>{t('Карта')}</th>
                  <th>{t('Статус')}</th>
                  <th className={e.num}>{t('Сумма')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td className={e.nowrap}>{shortDate(p.createdAt)}</td>
                    <td>
                      <Link href={creatorPath(p.creator.handle)}>
                        {p.creator.displayName}
                      </Link>
                      <div className={f.hint}>{p.creator.email}</div>
                    </td>
                    <td className={e.nowrap}>
                      {p.cardMask}
                      <div className={f.hint}>
                        {p.holderName ?? t('имя неизвестно')}
                      </div>
                    </td>
                    <td className={e.nowrap}>
                      <span className={payoutStatusClass(p.status)}>
                        {t(payoutStatusLabels[p.status])}
                      </span>
                      {(p.error || p.rejectReason) && (
                        <div className={f.hint}>
                          {p.error ?? p.rejectReason}
                        </div>
                      )}
                    </td>
                    <td className={e.num}>{formatSum(p.amountTiyin)}</td>
                    <td className={e.num}>
                      {p.status === 'requested' && (
                        <span style={{ display: 'inline-grid', gap: 6 }}>
                          <button
                            type="button"
                            className={s.btn}
                            style={{ height: 36 }}
                            disabled={busy === p.id}
                            onClick={() => act(p, 'approve')}
                          >
                            {t('Одобрить')}
                          </button>
                          <button
                            type="button"
                            className={s.ghost}
                            style={{ height: 36 }}
                            disabled={busy === p.id}
                            onClick={() => act(p, 'reject')}
                          >
                            {t('Отклонить')}
                          </button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
