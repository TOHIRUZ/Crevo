'use client';

import Link from 'next/link';
import { type ReactNode, use, useCallback, useEffect, useState } from 'react';
import { api, errorText, formatSum } from '../../../../../lib/api';
import { useT } from '../../../../../lib/i18n';
import { blockUser, UserStatus } from '../Users';
import {
  CLIENT_LABELS,
  PAY_KIND,
  PAY_STATUS,
  PROVIDER,
  ROLE,
  SUB_STATUS,
  Tag,
  date,
  dateTime,
  duration,
  num,
} from '../../_ui/Parts';
import a from '../../_ui/admin.module.css';

type Detail = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: string;
  lastSeenAt: string | null;
  blockedAt: string | null;
  blockReason: string | null;
  deletedAt: string | null;
  signupClient: string | null;
  signupCountry: string | null;
  signupRegion: string | null;
  creatorProfile: { id: string; handle: string; displayName: string } | null;
  paidTiyin: number;
  paymentsCount: number;
  reportsBy: number;
  reportsAgainst: number;
  subscriptions: {
    id: string;
    status: string;
    creator: { handle: string; displayName: string };
    tier: { title: string; priceMonthlyTiyin: number };
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
    trialEndsAt: string | null;
    createdAt: string;
  }[];
  payments: {
    id: string;
    createdAt: string;
    kind: string;
    status: string;
    provider: string | null;
    amountTiyin: number;
    error: string | null;
    creatorHandle: string;
  }[];
  activity: { day: string; client: string; country: string | null; region: string | null; views: number; watchedSec: number }[];
  pushDevices: { platform: string; lang: string; lastSeenAt: string }[];
  actions: { id: string; action: string; note: string | null; createdAt: string; admin: string }[];
};

/** Карточка пользователя: всё о человеке на одной странице. */
export function UserCard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const [u, setU] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      api<Detail>(`/admin/users/${id}`, { auth: true })
        .then(setU)
        .catch((err: unknown) => setError(errorText(err))),
    [id],
  );
  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <div className={a.error}>{error}</div>;
  if (!u) return <p className={a.muted}>{t('Загрузка…')}</p>;

  const devices = [...new Set(u.activity.map((x) => x.client))];
  const watch = u.activity.reduce((s, x) => s + x.watchedSec, 0);
  const views = u.activity.reduce((s, x) => s + x.views, 0);

  async function toggleBlock() {
    if (!u) return;
    setError(null);
    try {
      if (u.blockedAt) await api(`/admin/users/${u.id}/unblock`, { method: 'POST', auth: true });
      else if (!(await blockUser(u, t))) return;
      await load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <>
      <p className={a.muted}>
        <Link href="/admin/users">{t('← Все пользователи')}</Link>
      </p>
      <div className={a.head} style={{ marginTop: 10 }}>
        <div>
          <h1 className={a.title}>{u.displayName || u.email}</h1>
          <p className={a.lead}>
            {u.email} · {t(ROLE[u.role] ?? u.role)}
            {u.creatorProfile && (
              <>
                {' · '}
                <Link href={`/@${u.creatorProfile.handle}`}>@{u.creatorProfile.handle}</Link>
              </>
            )}{' '}
            · <UserStatus u={u} />
          </p>
          {u.blockReason && <p className={a.lead}>{t('Причина блокировки: {0}', u.blockReason)}</p>}
        </div>
        {u.role !== 'admin' && !u.deletedAt && (
          <button type="button" className={u.blockedAt ? a.btnGhost : a.btnDanger} onClick={toggleBlock}>
            {u.blockedAt ? t('Разблокировать') : t('Заблокировать')}
          </button>
        )}
      </div>

      <div className={a.cards}>
        <Info label={t('Зарегистрирован')} value={date(u.createdAt)} />
        <Info label={t('Последний заход')} value={u.lastSeenAt ? dateTime(u.lastSeenAt) : '—'} />
        <Info
          label={t('Откуда регистрация')}
          value={[u.signupClient && t(CLIENT_LABELS[u.signupClient]), u.signupRegion ?? u.signupCountry].filter(Boolean).join(' · ') || '—'}
        />
        <Info label={t('Заплатил всего')} value={`${formatSum(u.paidTiyin)} · ${num(u.paymentsCount)}`} />
        <Info label={t('Устройства за 60 дней')} value={devices.map((c) => t(CLIENT_LABELS[c])).join(', ') || '—'} />
        <Info label={t('Просмотры · время (60 дней)')} value={`${num(views)} · ${duration(watch, t)}`} />
        <Info label={t('Жалобы от него / на него')} value={`${num(u.reportsBy)} / ${num(u.reportsAgainst)}`} />
        <Info label={t('Пуш-устройства')} value={u.pushDevices.map((p) => p.platform).join(', ') || '—'} />
      </div>

      <h2 className={a.h2}>{t('Подписки')}</h2>
      <Table
        empty={t('Подписок нет.')}
        head={[t('Автор'), t('Тариф'), t('Статус'), t('Действует до'), t('С')]}
        rows={u.subscriptions.map((s) => [
          <Link key="c" href={`/@${s.creator.handle}`}>{s.creator.displayName}</Link>,
          `${s.tier.title} · ${formatSum(s.tier.priceMonthlyTiyin)}`,
          <span key="s">
            <Tag tone={SUB_STATUS[s.status]?.tone}>{t(SUB_STATUS[s.status]?.label ?? s.status)}</Tag>
            {s.trialEndsAt && <span className={a.sub}>{t('пробный до {0}', date(s.trialEndsAt))}</span>}
          </span>,
          date(s.currentPeriodEnd),
          date(s.createdAt),
        ])}
      />

      <h2 className={a.h2}>{t('Платежи')}</h2>
      <Table
        empty={t('Платежей нет.')}
        head={[t('Дата'), t('Что'), t('Автор'), t('Статус'), t('Сумма')]}
        rows={u.payments.map((p) => [
          dateTime(p.createdAt),
          `${t(PAY_KIND[p.kind] ?? p.kind)} · ${t(PROVIDER[p.provider ?? 'test'] ?? p.provider ?? '')}`,
          `@${p.creatorHandle}`,
          <span key="s">
            <Tag tone={PAY_STATUS[p.status]?.tone}>{t(PAY_STATUS[p.status]?.label ?? p.status)}</Tag>
            {p.error && <span className={a.sub}>{p.error}</span>}
          </span>,
          formatSum(p.amountTiyin),
        ])}
      />

      <h2 className={a.h2}>{t('Активность по дням')}</h2>
      <Table
        empty={t('Заходов пока нет.')}
        head={[t('День'), t('Устройство'), t('Регион'), t('Открыл постов'), t('Смотрел')]}
        rows={u.activity.map((x) => [
          date(`${x.day}T00:00:00`),
          t(CLIENT_LABELS[x.client]),
          x.region ?? x.country ?? '—',
          num(x.views),
          duration(x.watchedSec, t),
        ])}
      />

      {u.actions.length > 0 && (
        <>
          <h2 className={a.h2}>{t('Действия админов')}</h2>
          <Table
            empty=""
            head={[t('Когда'), t('Что'), t('Кто'), t('Причина')]}
            rows={u.actions.map((x) => [dateTime(x.createdAt), x.action, x.admin, x.note ?? '—'])}
          />
        </>
      )}
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className={a.card}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  return (
    <section className={a.panel}>
      {rows.length === 0 ? (
        <p className={a.empty}>{empty}</p>
      ) : (
        <div className={a.scroll}>
          <table className={a.table}>
            <thead>
              <tr>
                {head.map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
