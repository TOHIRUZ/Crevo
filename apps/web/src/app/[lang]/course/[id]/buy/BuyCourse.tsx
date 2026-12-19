'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import type { CourseDetail } from '@crevo/shared';
import {
  api,
  errorText,
  formatSum,
  type PaymentResult,
} from '../../../../../lib/api';
import { useT } from '../../../../../lib/i18n';
import { OneOffPay } from '../../../_pay/OneOffPay';
import c from '../../../_pay/pay.module.css';
import s from '../../../_auth/form.module.css';
import { useMe } from '../../../_auth/useMe';
import { lessonsText } from '../../../_course/format';

/** Покупка онлайн-курса. Только сайт: в приложениях покупок нет. */
export function BuyCourse({ params }: { params: Promise<{ id: string }> }) {
  const t = useT();
  const { id } = use(params);
  const { me, error: meError } = useMe(`/course/${id}/buy`);
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [done, setDone] = useState<PaymentResult | null>(null);

  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    api<CourseDetail>(`/courses/${id}`, { auth: true })
      .then((x) => !cancelled && setCourse(x))
      .catch((err: unknown) => !cancelled && setLoadError(err));
    return () => {
      cancelled = true;
    };
  }, [me, id]);

  const failure = meError ?? loadError;
  if (failure) return <div className={s.error}>{errorText(failure)}</div>;
  if (!me || !course) return <p className={s.muted}>{t('Загрузка…')}</p>;

  const forever =
    course.purchased ||
    course.accessReason === 'owner' ||
    course.accessReason === 'admin' ||
    course.access === 'free';
  if (done || forever) {
    return (
      <div className={c.done}>
        <span className={c.doneMark}>✓</span>
        <h1 className={s.title}>
          {done ? t('Курс ваш') : t('Курс уже открыт вам')}
        </h1>
        <p className={s.lead}>
          {t(
            '«{0}» открыт навсегда: на сайте, в приложении и на ТВ.',
            course.title,
          )}
        </p>
        <div className={s.actions} style={{ width: '100%' }}>
          <Link href={`/course/${course.id}`} className={s.linkBtn}>
            {t('К урокам')}
          </Link>
        </div>
      </div>
    );
  }

  if (!course.priceTiyin)
    return <div className={s.error}>{t('Этот курс не продаётся.')}</div>;

  return (
    <>
      <h1 className={s.title}>{t('Покупка курса')}</h1>
      <div className={c.tier}>
        {course.cover?.url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={c.cover} src={course.cover.url} alt="" />
        )}
        <span className={s.muted}>{course.creator.displayName}</span>
        <span className={c.tierTitle}>{course.title}</span>
        <span className={s.hint}>{lessonsText(course.lessonCount)}</span>
        <span className={c.price}>{formatSum(course.priceTiyin)}</span>
        {course.accessReason === 'subscribed' && (
          <span className={s.hint}>
            {t(
              'Сейчас курс открыт вам по подписке. Купленный курс останется с вами, даже если подписка закончится.',
            )}
          </span>
        )}
      </div>
      <OneOffPay
        url={`/courses/${course.id}/purchase`}
        body={{}}
        amountTiyin={course.priceTiyin}
        onDone={setDone}
      />
    </>
  );
}
