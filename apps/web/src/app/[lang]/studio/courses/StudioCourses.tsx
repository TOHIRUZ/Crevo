'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { CourseSummary } from '@crevo/shared';
import { api, errorText } from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import f from '../../_auth/form.module.css';
import { useMe } from '../../_auth/useMe';
import {
  accessBadge,
  courseGradient,
  lessonsText,
  studentsText,
} from '../../_course/format';
import s from '../studio.module.css';

/** Курсы автора в студии: черновики и опубликованные. */
export function StudioCourses() {
  const t = useT();
  const { me, error: meError } = useMe('/studio/courses');
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!me?.creatorProfile) return;
    let cancelled = false;
    api<{ items: CourseSummary[] }>('/studio/courses', { auth: true })
      .then((r) => !cancelled && setCourses(r.items))
      .catch((err: unknown) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, [me]);

  if (meError || error)
    return <div className={f.error}>{errorText(meError ?? error)}</div>;
  if (!me) return <p className={f.muted}>{t('Загрузка…')}</p>;
  if (!me.creatorProfile)
    return (
      <div className={s.empty}>
        <strong>{t('Курсы доступны авторам')}</strong>
        <Link href="/creator/new" className={s.btn}>
          {t('Создать страницу автора')}
        </Link>
      </div>
    );

  return (
    <>
      <div className={s.head}>
        <div>
          <h1 className={f.title}>{t('Онлайн-курсы')}</h1>
          <p className={f.lead}>
            {t(
              'Соберите курс из модулей и уроков. Продавайте его навсегда, открывайте по подписке или бесплатно.',
            )}
          </p>
        </div>
        <Link href="/studio/course" className={s.btn}>
          {t('+ Новый курс')}
        </Link>
      </div>

      {courses === null ? (
        <p className={f.muted}>{t('Загрузка…')}</p>
      ) : courses.length === 0 ? (
        <div className={s.empty}>
          <strong>{t('Курсов пока нет')}</strong>
          <span>
            {t(
              'Курс: модули с уроками по порядку. Ученики видят свой прогресс и продолжают с того же места на сайте, в приложении и на ТВ.',
            )}
          </span>
          <Link href="/studio/course" className={s.btn}>
            {t('Создать первый курс')}
          </Link>
        </div>
      ) : (
        <div className={s.list}>
          {courses.map((c) => (
            <Link
              key={c.id}
              href={`/studio/course?id=${c.id}`}
              className={s.row}
            >
              {c.cover?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.cover.url} alt="" className={s.thumb} />
              ) : (
                <span
                  className={s.thumb}
                  style={{ background: courseGradient(c.id), color: '#fff' }}
                >
                  🎓
                </span>
              )}
              <div>
                <div className={s.rowTitle}>{c.title}</div>
                <div className={s.meta}>
                  <span className={c.draft ? s.badgeDraft : s.badge}>
                    {c.hidden
                      ? t('Скрыт модератором')
                      : c.draft
                        ? t('Черновик')
                        : t('Опубликован')}
                  </span>
                  <span className={s.badge}>{accessBadge(c)}</span>
                  <span className={s.badge}>{lessonsText(c.lessonCount)}</span>
                  {c.students > 0 && (
                    <span className={s.badge}>{studentsText(c.students)}</span>
                  )}
                </div>
              </div>
              <span className={f.muted}>{t('Изменить →')}</span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
