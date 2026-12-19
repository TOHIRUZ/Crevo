'use client';

import Link from 'next/link';
import { use, useEffect, useState } from 'react';
import type { CourseDetail, Translate } from '@crevo/shared';
import {
  ApiRequestError,
  api,
  creatorPath,
  errorText,
  formatSum,
} from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { Avatar } from '../../_site/Avatar';
import { CoursePolls } from '../../_course/CoursePolls';
import { formatDuration } from '../../_watch/format';
import { LockIcon } from '../../_watch/icons';
import { useSignedIn } from '../../_watch/session';
import p from '../../_watch/page.module.css';
import {
  accessBadge,
  courseGradient,
  firstOpenLesson,
  hoursText,
  lessonPath,
  lessonsText,
  modulesText,
  progressShare,
  studentsText,
} from '../../_course/format';
import s from '../../_course/course.module.css';

export function CoursePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Screen key={id} id={id} />;
}

/** Как открыть закрытый курс: подписка нужного уровня и/или покупка. */
function unlockText(c: CourseDetail, t: Translate) {
  if (c.access === 'paid')
    return t('Курс открывается после покупки: навсегда, со всеми уроками.');
  if (c.access === 'tier')
    return t('Курс входит в тариф «{0}» и выше.', c.minTier?.title ?? '');
  return t('Курс входит в любую подписку на автора.');
}

function Screen({ id }: { id: string }) {
  const t = useT();
  const signedIn = useSignedIn();
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (signedIn === null) return;
    let cancelled = false;
    api<CourseDetail>(`/courses/${id}`, { auth: true })
      .then((c) => {
        if (cancelled) return;
        setCourse(c);
        document.title = `${c.title} — ${c.creator.displayName} · Crevo`;
      })
      .catch((err: unknown) => !cancelled && setError(err));
    return () => {
      cancelled = true;
    };
  }, [id, signedIn]);

  if (error) {
    const missing = error instanceof ApiRequestError && error.status === 404;
    return (
      <div className={p.page}>
        <div className={p.empty}>
          <strong>
            {missing ? t('Курс не найден') : t('Не удалось загрузить')}
          </strong>
          <span>
            {missing
              ? t('Возможно, автор его удалил или ссылка неверная.')
              : errorText(error)}
          </span>
          <Link href="/courses" className={p.btn}>
            {t('Все курсы')}
          </Link>
        </div>
      </div>
    );
  }
  if (!course)
    return (
      <div className={`${p.page} ${p.narrow}`}>
        <div className={s.hero}>
          <div className={s.heroCover} />
        </div>
      </div>
    );

  const isOwner = course.accessReason === 'owner';
  const first = firstOpenLesson(course.modules);
  const next = course.myProgress?.nextLessonId ?? null;
  const duration = hoursText(course.totalDurationSec);
  const share = Math.round(progressShare(course) * 100);
  let number = 0;

  return (
    <div className={`${p.page} ${p.narrow}`}>
      <div className={s.hero}>
        <div
          className={s.heroCover}
          style={
            course.cover?.url
              ? undefined
              : { background: courseGradient(course.id) }
          }
        >
          {course.cover?.url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={course.cover.url} alt="" />
          )}
        </div>
        <div className={s.heroText}>
          <span className={s.label}>
            {course.draft ? t('Черновик курса') : t('Онлайн-курс')}
          </span>
          <h1 className={s.h1}>{course.title}</h1>
          <Link href={creatorPath(course.creator.handle)} className={s.creator}>
            <Avatar
              name={course.creator.displayName}
              url={course.creator.avatarUrl}
              size={34}
            />
            {course.creator.displayName}
          </Link>
          <div className={s.facts}>
            <span className={s.fact}>{modulesText(course.moduleCount)}</span>
            <span className={s.fact}>{lessonsText(course.lessonCount)}</span>
            {duration && <span className={s.fact}>{duration}</span>}
            {course.students > 0 && (
              <span className={s.fact}>{studentsText(course.students)}</span>
            )}
            <span className={s.fact}>{accessBadge(course)}</span>
          </div>

          <div className={s.ctaBox}>
            {isOwner ? (
              <>
                <span className={s.small}>
                  {t(
                    'Это ваш курс. Ученики видят страницу так же, но без кнопки редактирования.',
                  )}
                </span>
                <Link href={`/studio/course?id=${course.id}`} className={s.btn}>
                  {t('Редактировать курс')}
                </Link>
              </>
            ) : course.locked ? (
              <>
                <span className={s.small}>
                  <LockIcon size={14} /> {unlockText(course, t)}
                </span>
                {course.priceTiyin && (
                  <>
                    <span className={s.ctaPrice}>
                      {formatSum(course.priceTiyin)}
                    </span>
                    <Link href={`/course/${course.id}/buy`} className={s.btn}>
                      {t('Купить курс')}
                    </Link>
                  </>
                )}
                {course.access === 'tier' && course.minTier && (
                  <Link
                    href={`/subscribe/${course.minTier.id}`}
                    className={course.priceTiyin ? s.btnGhost : s.btn}
                  >
                    {t('Оформить «{0}»', course.minTier.title)}
                  </Link>
                )}
                {course.access === 'subscribers' && (
                  <Link
                    href={`${creatorPath(course.creator.handle)}#tiers`}
                    className={course.priceTiyin ? s.btnGhost : s.btn}
                  >
                    {t('Подписаться на автора')}
                  </Link>
                )}
                {first && (
                  <Link href={lessonPath(first.id)} className={s.btnGhost}>
                    {t('Смотреть пробный урок')}
                  </Link>
                )}
                {signedIn === false && (
                  <Link
                    href={`/login?next=${encodeURIComponent(`/course/${course.id}`)}`}
                    className={s.small}
                  >
                    {t('Уже купили или подписаны? Войдите')}
                  </Link>
                )}
              </>
            ) : (
              <>
                {course.myProgress && (
                  <div className={s.progressLine}>
                    <div className={s.progressTrack}>
                      <div
                        className={s.barFill}
                        style={{ width: `${share}%` }}
                      />
                    </div>
                    {t(
                      '{0} из {1}',
                      course.myProgress.completed,
                      course.myProgress.total,
                    )}
                  </div>
                )}
                {course.myProgress && !next ? (
                  <span className={s.done}>
                    ✓ {t('Курс пройден. Поздравляем!')}
                  </span>
                ) : null}
                {(next ?? first) && (
                  <Link
                    href={lessonPath((next ?? first!.id) as string)}
                    className={s.btn}
                  >
                    {course.myProgress
                      ? next
                        ? t('Продолжить обучение')
                        : t('Пересмотреть')
                      : t('Начать обучение')}
                  </Link>
                )}
                {course.purchased ? (
                  <span className={s.small}>
                    {t('Курс куплен: доступ навсегда.')}
                  </span>
                ) : (
                  course.accessReason === 'subscribed' &&
                  course.priceTiyin && (
                    <Link href={`/course/${course.id}/buy`} className={s.small}>
                      {t(
                        'Открыт по подписке. Купить навсегда за {0}',
                        formatSum(course.priceTiyin),
                      )}
                    </Link>
                  )
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {course.description && (
        <section className={s.section}>
          <h2 className={s.h2}>{t('О курсе')}</h2>
          <div className={s.description}>{course.description}</div>
        </section>
      )}

      {!course.locked && <CoursePolls courseId={course.id} />}

      <section className={s.section}>
        <h2 className={s.h2}>{t('Программа курса')}</h2>
        {course.modules.map((m) => (
          <div key={m.id} className={s.module}>
            <div className={s.moduleHead}>
              <span>{m.title}</span>
              <span className={s.small}>{lessonsText(m.lessons.length)}</span>
            </div>
            {m.lessons.map((l) => {
              number++;
              const inner = (
                <>
                  <span
                    className={
                      l.myProgress?.completed ? s.lessonDone : s.lessonNum
                    }
                  >
                    {l.myProgress?.completed ? '✓' : number}
                  </span>
                  <span
                    className={`${s.lessonTitle} ${l.locked ? s.lessonMuted : ''}`}
                  >
                    {l.title}
                  </span>
                  {l.isPreview && !isOwner && course.locked && (
                    <span className={s.previewTag}>{t('Пробный')}</span>
                  )}
                  {(l.hasQuiz || l.hasHomework) && (
                    <span className={s.small}>
                      {[
                        l.hasQuiz ? t('тест') : '',
                        l.hasHomework ? t('ДЗ') : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  )}
                  {l.durationSec ? (
                    <span className={s.small}>
                      {formatDuration(l.durationSec)}
                    </span>
                  ) : null}
                  {l.locked && (
                    <span className={s.lessonMuted}>
                      <LockIcon size={16} />
                    </span>
                  )}
                </>
              );
              return l.locked ? (
                <div key={l.id} className={s.lesson}>
                  {inner}
                </div>
              ) : (
                <Link key={l.id} href={lessonPath(l.id)} className={s.lesson}>
                  {inner}
                </Link>
              );
            })}
            {m.lessons.length === 0 && (
              <div className={`${s.lesson} ${s.lessonMuted}`}>
                {t('Уроков пока нет')}
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
