'use client';

import Link from 'next/link';
import type { CourseSummary } from '@crevo/shared';
import { useT } from '../../../lib/i18n';
import {
  accessBadge,
  coursePath,
  courseGradient,
  hoursText,
  lessonPath,
  lessonsText,
  progressShare,
} from './format';
import s from './course.module.css';

/** Карточка курса: обложка, цена или доступ, уроки, прогресс зрителя. */
export function CourseCard({
  course,
  showAuthor = true,
  href,
}: {
  course: CourseSummary;
  showAuthor?: boolean;
  /** Куда ведёт карточка; по умолчанию на страницу курса (начатый курс: к следующему уроку). */
  href?: string;
}) {
  const t = useT();
  const started = course.myProgress;
  const target =
    href ??
    (started?.nextLessonId && !course.locked
      ? lessonPath(started.nextLessonId)
      : coursePath(course.id));
  const duration = hoursText(course.totalDurationSec);
  return (
    <Link href={target} className={s.card}>
      <div
        className={s.cover}
        style={
          course.cover?.url
            ? undefined
            : { background: courseGradient(course.id) }
        }
      >
        {course.cover?.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={course.cover.url} alt="" loading="lazy" />
        ) : (
          <span className={s.coverTitle}>{course.title}</span>
        )}
        <span className={s.kicker}>
          {course.draft ? t('Черновик') : t('Курс')}
        </span>
        {course.locked || course.access === 'free' ? (
          <span className={s.price}>{accessBadge(course)}</span>
        ) : (
          course.purchased && <span className={s.price}>{t('Куплен')}</span>
        )}
      </div>
      {started && (
        <div className={s.bar}>
          <div
            className={s.barFill}
            style={{ width: `${Math.round(progressShare(course) * 100)}%` }}
          />
        </div>
      )}
      <div className={s.body}>
        <span className={s.title}>{course.title}</span>
        {showAuthor && (
          <span className={s.author}>{course.creator.displayName}</span>
        )}
        <span className={s.meta}>
          <span>{lessonsText(course.lessonCount)}</span>
          {duration && <span>{duration}</span>}
          {started ? (
            <span>
              {t('пройдено {0} из {1}', started.completed, started.total)}
            </span>
          ) : (
            course.locked &&
            course.previewCount > 0 && <span>{t('есть пробные уроки')}</span>
          )}
        </span>
      </div>
    </Link>
  );
}
