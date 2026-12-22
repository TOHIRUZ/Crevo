'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import type { MessageOffer } from '@crevo/shared';
import { api, errorText, formatSum } from '../../../../../lib/api';
import { useT } from '../../../../../lib/i18n';
import s from '../../../_auth/form.module.css';
import { useMe } from '../../../_auth/useMe';
import { OneOffPay } from '../../../_pay/OneOffPay';
import c from '../../../_pay/pay.module.css';
import { filesText } from '../../../messages/text';

/** Оплата личного сообщения. Только сайт. */
export function BuyMessage({
  params,
}: {
  params: Promise<{ messageId: string }>;
}) {
  const { messageId } = use(params);
  const t = useT();
  const { me, error: meError } = useMe(`/buy/message/${messageId}`);
  const [offer, setOffer] = useState<MessageOffer | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [paid, setPaid] = useState(false);

  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    api<MessageOffer>(`/messages/${messageId}/offer`, { auth: true })
      .then((o) => !cancelled && setOffer(o))
      .catch((err: unknown) => !cancelled && setLoadError(err));
    return () => {
      cancelled = true;
    };
  }, [me, messageId]);

  const failure = meError ?? loadError;
  if (failure) return <div className={s.error}>{errorText(failure)}</div>;
  if (!me || !offer) return <p className={s.muted}>{t('Загрузка…')}</p>;

  if (paid || offer.purchased)
    return (
      <div className={c.done}>
        <span className={c.doneMark}>✓</span>
        <h1 className={s.title}>{t('Сообщение открыто')}</h1>
        <p className={s.lead}>
          {t('Оно останется в переписке, и на сайте, и в приложении.')}
        </p>
        <div className={s.actions} style={{ width: '100%' }}>
          <Link
            href={`/messages/${offer.conversationId}`}
            className={s.linkBtn}
          >
            {t('Прочитать')}
          </Link>
        </div>
      </div>
    );

  return (
    <>
      <h1 className={s.title}>{t('Платное сообщение')}</h1>
      <div className={c.tier}>
        <span className={s.muted}>{offer.creator.displayName}</span>
        <span className={c.tierTitle}>
          {offer.teaser || t('Закрытое сообщение')}
        </span>
        <span className={s.hint}>
          {filesText(offer.mediaCount) || t('Текст')}
        </span>
        <span className={c.price}>{formatSum(offer.priceTiyin)}</span>
      </div>
      <OneOffPay
        url={`/messages/${offer.id}/purchase`}
        body={{}}
        amountTiyin={offer.priceTiyin}
        onDone={() => setPaid(true)}
      />
    </>
  );
}
