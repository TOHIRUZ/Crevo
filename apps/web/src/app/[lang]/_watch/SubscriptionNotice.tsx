'use client';

import type { SubscriptionNotice } from '@crevo/shared';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, creatorPath } from '../../../lib/api';
import { fmtDate, useT } from '../../../lib/i18n';
import { CloseIcon } from './icons';
import { useSignedIn } from './session';
import s from './notice.module.css';

const HIDDEN_KEY = 'crevo.notices.hidden';
const noticeId = (n: SubscriptionNotice) =>
  `${n.kind}:${n.subscriptionId}:${n.until}`;

function hiddenIds(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]');
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

/** Куда вернуться ушедшему: сразу к оплате, а если тариф в архиве, то к списку тарифов автора. */
export const returnPath = (
  tier: { id: string; isArchived: boolean },
  handle: string,
) =>
  tier.isArchived ? `${creatorPath(handle)}#tiers` : `/subscribe/${tier.id}`;

/**
 * Плашка над страницей: оплата не прошла, подписка скоро закончится или есть скидка на возвращение.
 * Показываем одну, самую срочную. Закрытая плашка не появляется до следующего такого события.
 */
export function SubscriptionNoticeBar() {
  const t = useT();
  const signedIn = useSignedIn();
  const [notices, setNotices] = useState<SubscriptionNotice[]>([]);

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    api<SubscriptionNotice[]>('/me/subscription-notices', { auth: true })
      .then((list) => {
        if (cancelled) return;
        const hidden = hiddenIds();
        setNotices(list.filter((n) => !hidden.includes(noticeId(n))));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  const notice = notices[0];
  if (!notice) return null;

  const name = notice.creator.displayName;
  const until = fmtDate(notice.until, { day: 'numeric', month: 'long' });
  const renew = `/renew/${notice.subscriptionId}`;
  const view = {
    payment_failed: {
      text: t(
        '{0}: не удалось продлить подписку. Доступ открыт до {1}.',
        name,
        until,
      ),
      action: t('Оплатить'),
      href: renew,
    },
    no_card: {
      text: t(
        '{0}: к подписке не привязана карта, {1} она не продлится.',
        name,
        until,
      ),
      action: t('Выбрать карту'),
      href: renew,
    },
    trial_ending: {
      text: t(
        '{0}: пробный период заканчивается {1}, потом подписка станет платной.',
        name,
        until,
      ),
      action: t('Управлять'),
      href: '/account',
    },
    ending: {
      text: t(
        '{0}: подписка отменена и закончится {1}. Возобновить можно без оплаты сегодня.',
        name,
        until,
      ),
      action: t('Возобновить'),
      href: '/account',
    },
    winback: {
      text: t(
        '{0}: вернитесь со скидкой {1}%. Предложение до {2}.',
        name,
        notice.offer?.percentOff ?? 0,
        until,
      ),
      action: t('Подписаться снова'),
      href: returnPath(notice.tier, notice.creator.handle),
    },
  }[notice.kind];

  function hide() {
    localStorage.setItem(
      HIDDEN_KEY,
      JSON.stringify([...hiddenIds(), noticeId(notice)].slice(-50)),
    );
    setNotices((list) => list.slice(1));
  }

  return (
    <div
      className={`${s.bar} ${notice.kind === 'payment_failed' ? s.urgent : ''}`}
      role="status"
    >
      <span className={s.text}>{view.text}</span>
      <Link href={view.href} className={s.action}>
        {view.action}
      </Link>
      <button
        type="button"
        className={s.close}
        onClick={hide}
        aria-label={t('Скрыть')}
      >
        <CloseIcon size={18} />
      </button>
    </div>
  );
}
