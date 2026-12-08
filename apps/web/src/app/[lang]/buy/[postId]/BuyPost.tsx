'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import type { PostView } from '@crevo/shared';
import {
  api,
  type CreatorRef,
  errorText,
  formatSum,
  type PaymentResult,
} from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { OneOffPay } from '../../_pay/OneOffPay';
import c from '../../_pay/pay.module.css';
import s from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';

type Post = PostView & { creator: CreatorRef };

/** Покупка отдельного закрытого поста. Только сайт. */
export function BuyPost({ params }: { params: Promise<{ postId: string }> }) {
  const t = useT();
  const { postId } = use(params);
  const { me, error: meError } = useMe(`/buy/${postId}`);
  const [post, setPost] = useState<Post | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [done, setDone] = useState<PaymentResult | null>(null);

  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    api<Post>(`/posts/${postId}`, { auth: true })
      .then((p) => !cancelled && setPost(p))
      .catch((err: unknown) => !cancelled && setLoadError(err));
    return () => {
      cancelled = true;
    };
  }, [me, postId]);

  const failure = meError ?? loadError;
  if (failure) return <div className={s.error}>{errorText(failure)}</div>;
  if (!me || !post) return <p className={s.muted}>{t('Загрузка…')}</p>;

  if (done || !post.locked) {
    return (
      <div className={c.done}>
        <span className={c.doneMark}>✓</span>
        <h1 className={s.title}>
          {done ? t('Пост ваш') : t('Пост уже открыт вам')}
        </h1>
        <p className={s.lead}>
          {t('«{0}» открыт навсегда, и на сайте, и в приложении.', post.title)}
        </p>
        <div className={s.actions} style={{ width: '100%' }}>
          <Link href={`/p/${post.id}`} className={s.linkBtn}>
            {t('Открыть пост')}
          </Link>
        </div>
      </div>
    );
  }

  if (!post.priceTiyin)
    return (
      <div className={s.error}>{t('Этот пост не продаётся отдельно.')}</div>
    );

  return (
    <>
      <h1 className={s.title}>{t('Покупка поста')}</h1>
      <div className={c.tier}>
        {post.cover?.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={c.cover} src={post.cover.url} alt="" />
        )}
        <span className={s.muted}>{post.creator.displayName}</span>
        <span className={c.tierTitle}>{post.title}</span>
        <span className={c.price}>{formatSum(post.priceTiyin)}</span>
        <span className={s.hint}>
          {t('Или подпишитесь на автора, чтобы открыть все его посты.')}
        </span>
      </div>
      <OneOffPay
        url={`/posts/${post.id}/purchase`}
        body={{}}
        amountTiyin={post.priceTiyin}
        onDone={setDone}
      />
    </>
  );
}
