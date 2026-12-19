'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import type { CourseDetail, LessonView } from '@crevo/shared';
import {
  ApiRequestError,
  api,
  creatorPath,
  errorText,
  formatSum,
} from '../../../../lib/api';
import { useT } from '../../../../lib/i18n';
import { VideoPlayer, type TimeEvent } from '../../_site/VideoPlayer';
import { formatDuration, gradientFor } from '../../_watch/format';
import { LockIcon } from '../../_watch/icons';
import { useSignedIn } from '../../_watch/session';
import { Gallery } from '../../p/[id]/Watch';
import p from '../../_watch/page.module.css';
import w from '../../p/[id]/watch.module.css';
import { coursePath, lessonPath } from '../../_course/format';
import s from '../../_course/course.module.css';
import { LessonTasks } from './LessonTasks';

export function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Screen key={id} id={id} />;
}

/** Секунда, с которой продолжить видео урока. */
const resumeFrom = (l: LessonView) => {
  const pr = l.myProgress;
  return pr && !pr.completed && pr.positionSec >= 5 ? pr.positionSec : 0;
};

function Screen({ id }: { id: string }) {
  const t = useT();
  const router = useRouter();
  const signedIn = useSignedIn();
  const [lesson, setLesson] = useState<LessonView | null>(null);
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [completed, setCompleted] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (signedIn === null) return;
    let cancelled = false;
    api<LessonView>(`/lessons/${id}`, { auth: true })
      .then((l) => {
        if (cancelled) return;
        setLesson(l);
        setCompleted(Boolean(l.myProgress?.completed));
        document.title = `${l.title} — ${l.course.title} · Crevo`;
        // Открытый урок без видео сразу попадает в «начатые», чтобы курс был в «Моих курсах».
        if (signedIn && !l.locked && !l.media.some((m) => m.kind === 'video'))
          void api(`/lessons/${id}/progress`, {
            method: 'PUT',
            body: { positionSec: 0 },
            auth: true,
          }).catch(() => undefined);
        return api<CourseDetail>(`/courses/${l.courseId}`, { auth: true }).then(
          (c) => !cancelled && setCourse(c),
        );
      })
      .catch((err: unknown) => !cancelled && setError(err));
    window.scrollTo({ top: 0 });
    return () => {
      cancelled = true;
    };
  }, [id, signedIn]);

  const markDone = useCallback(
    async (value: boolean) => {
      setSaving(true);
      try {
        await api(`/lessons/${id}/progress`, {
          method: 'PUT',
          body: { completed: value },
          auth: true,
        });
        setCompleted(value);
        setCourse((c) => c && markInOutline(c, id, value));
      } catch (err) {
        setError(err);
      } finally {
        setSaving(false);
      }
    },
    [id],
  );

  if (error) {
    const missing = error instanceof ApiRequestError && error.status === 404;
    return (
      <div className={p.page}>
        <div className={p.empty}>
          <strong>
            {missing ? t('Урок не найден') : t('Не удалось загрузить')}
          </strong>
          <span>
            {missing ? t('Возможно, автор его удалил.') : errorText(error)}
          </span>
          <Link href="/courses" className={p.btn}>
            {t('Все курсы')}
          </Link>
        </div>
      </div>
    );
  }

  let number = 0;
  return (
    <div className={s.lessonLayout}>
      <div>
        {lesson ? (
          <Stage
            lesson={lesson}
            signedIn={Boolean(signedIn)}
            onCompleted={() => {
              setCompleted(true);
              setCourse((c) => c && markInOutline(c, id, true));
            }}
          />
        ) : (
          <div className={w.stageSkeleton} />
        )}
        {lesson && (
          <>
            <div className={s.lessonHead}>
              <div>
                <span className={s.small}>
                  {t(
                    'Урок {0} из {1} · {2}',
                    lesson.number,
                    lesson.total,
                    lesson.moduleTitle,
                  )}
                </span>
                <h1 className={s.lessonH1}>{lesson.title}</h1>
              </div>
              <div className={s.row}>
                {lesson.prevLessonId && (
                  <Link
                    href={lessonPath(lesson.prevLessonId)}
                    className={s.btnGhost}
                  >
                    {t('← Назад')}
                  </Link>
                )}
                {signedIn && !lesson.locked && (
                  <button
                    type="button"
                    className={s.btnGhost}
                    disabled={saving}
                    onClick={() => void markDone(!completed)}
                  >
                    {completed ? `✓ ${t('Пройден')}` : t('Отметить пройденным')}
                  </button>
                )}
                {lesson.nextLessonId && !lesson.locked && (
                  <button
                    type="button"
                    className={s.btn}
                    onClick={() => {
                      // «Дальше» засчитывает текущий урок, если ученик его ещё не отметил.
                      if (signedIn && !lesson.locked && !completed)
                        void markDone(true);
                      router.push(lessonPath(lesson.nextLessonId!));
                    }}
                  >
                    {t('Следующий урок →')}
                  </button>
                )}
              </div>
            </div>
            {lesson.body && <div className={w.article}>{lesson.body}</div>}
            {lesson.media.some((m) => m.kind === 'video') &&
              lesson.media.some((m) => m.kind === 'image' && m.url) && (
                <div style={{ marginTop: 24 }}>
                  <Gallery
                    urls={lesson.media
                      .filter((m) => m.kind === 'image' && m.url)
                      .map((m) => m.url!)}
                  />
                </div>
              )}
            <LessonTasks
              lesson={lesson}
              signedIn={Boolean(signedIn)}
              onCompleted={() => {
                setCompleted(true);
                setCourse((c) => c && markInOutline(c, id, true));
              }}
            />
          </>
        )}
      </div>

      <aside className={s.side}>
        {lesson && (
          <div className={s.sideHead}>
            <Link href={coursePath(lesson.courseId)}>
              {lesson.course.title}
            </Link>
            <div className={s.small}>
              <Link href={creatorPath(lesson.course.creator.handle)}>
                {lesson.course.creator.displayName}
              </Link>
              {course?.myProgress &&
                ` · ${t('пройдено {0} из {1}', course.myProgress.completed, course.myProgress.total)}`}
            </div>
          </div>
        )}
        {course?.modules.map((m) => (
          <div key={m.id} className={s.module}>
            <div className={s.moduleHead}>{m.title}</div>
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
                  {(l.hasQuiz || l.hasHomework) && (
                    <span
                      className={s.small}
                      title={[
                        l.hasQuiz ? t('Тест') : '',
                        l.hasHomework ? t('Домашнее задание') : '',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    >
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
                      <LockIcon size={14} />
                    </span>
                  )}
                </>
              );
              const cls = l.id === id ? s.lessonOn : s.lesson;
              return l.locked ? (
                <div key={l.id} className={cls}>
                  {inner}
                </div>
              ) : (
                <Link key={l.id} href={lessonPath(l.id)} className={cls}>
                  {inner}
                </Link>
              );
            })}
          </div>
        ))}
      </aside>
    </div>
  );
}

/** Отметка урока в оглавлении и счётчик курса без перезагрузки. */
function markInOutline(c: CourseDetail, lessonId: string, done: boolean) {
  let delta = 0;
  const modules = c.modules.map((m) => ({
    ...m,
    lessons: m.lessons.map((l) => {
      if (l.id !== lessonId) return l;
      if (Boolean(l.myProgress?.completed) !== done) delta = done ? 1 : -1;
      return {
        ...l,
        myProgress: {
          positionSec: l.myProgress?.positionSec ?? 0,
          durationSec: l.myProgress?.durationSec ?? null,
          completed: done,
        },
      };
    }),
  }));
  const total = modules.reduce((n, m) => n + m.lessons.length, 0);
  return {
    ...c,
    modules,
    myProgress: {
      completed: (c.myProgress?.completed ?? 0) + delta,
      total,
      nextLessonId: c.myProgress?.nextLessonId ?? null,
      lastActivityAt: new Date().toISOString(),
    },
  };
}

/** Видео, фото, обложка текстового урока или экран «Урок закрыт». */
function Stage({
  lesson,
  signedIn,
  onCompleted,
}: {
  lesson: LessonView;
  signedIn: boolean;
  onCompleted: () => void;
}) {
  const t = useT();
  const [startAt] = useState(() => resumeFrom(lesson));
  const lastSent = useRef(0);
  const doneSent = useRef(Boolean(lesson.myProgress?.completed));

  const report = useCallback(
    (positionSec: number, durationSec: number | null, event: TimeEvent) => {
      if (!signedIn || lesson.locked) return;
      const now = Date.now();
      const nearEnd = !!durationSec && positionSec >= durationSec * 0.9;
      if (
        event === 'tick' &&
        now - lastSent.current < 10_000 &&
        !(nearEnd && !doneSent.current)
      )
        return;
      lastSent.current = now;
      if (nearEnd && !doneSent.current) {
        doneSent.current = true;
        onCompleted();
      }
      void api(`/lessons/${lesson.id}/progress`, {
        method: 'PUT',
        body: { positionSec, durationSec },
        auth: true,
        keepalive: event === 'leave',
      }).catch(() => undefined);
    },
    [signedIn, lesson.id, lesson.locked, onCompleted],
  );

  if (lesson.locked) {
    const c = lesson.course;
    return (
      <div className={w.stage}>
        <div
          className={w.locked}
          style={{ background: gradientFor(lesson.id) }}
        >
          <span className={w.lockIcon}>
            <LockIcon size={30} />
          </span>
          <span className={w.lockedTitle}>
            {c.access === 'paid'
              ? t('Урок доступен после покупки курса')
              : c.access === 'tier'
                ? t(
                    'Урок доступен на тарифе «{0}» и выше',
                    c.minTier?.title ?? '',
                  )
                : t('Урок доступен подписчикам автора')}
          </span>
          {c.priceTiyin ? (
            <Link href={`/course/${c.id}/buy`} className={w.cta}>
              {t('Купить курс за {0}', formatSum(c.priceTiyin))}
            </Link>
          ) : (
            <Link href={coursePath(c.id)} className={w.cta}>
              {t('Как открыть курс')}
            </Link>
          )}
          {!signedIn && (
            <Link
              href={`/login?next=${encodeURIComponent(lessonPath(lesson.id))}`}
              className={w.lockedLogin}
            >
              {t('Уже купили? Войдите')}
            </Link>
          )}
        </div>
      </div>
    );
  }

  const video = lesson.media.find((m) => m.kind === 'video');
  if (video) {
    if (video.status !== 'ready')
      return (
        <div className={w.stage}>
          <div
            className={w.locked}
            style={{ background: gradientFor(lesson.id) }}
          >
            <span className={w.lockedTitle}>
              {video.status === 'errored'
                ? t('Видео не удалось обработать')
                : t('Видео обрабатывается')}
            </span>
          </div>
        </div>
      );
    return (
      <div className={w.stage}>
        <VideoPlayer
          media={video}
          className={w.video}
          startAt={startAt}
          autoPlay
          onTime={report}
        />
      </div>
    );
  }
  const photos = lesson.media.filter(
    (m) => m.kind === 'image' && m.status === 'ready' && m.url,
  );
  if (photos.length) return <Gallery urls={photos.map((m) => m.url!)} />;
  return (
    <div
      className={w.textHero}
      style={{ background: gradientFor(lesson.courseId) }}
    >
      <span className={w.textHeroLabel}>{t('Урок {0}', lesson.number)}</span>
      <h2 className={w.textHeroTitle}>{lesson.title}</h2>
    </div>
  );
}
