'use client';

import Link from 'next/link';
import type { StudioMode, StudioSummary } from '@crevo/shared';
import { useT } from '../../../lib/i18n';
import s from './studio.module.css';

type Step = { label: string; href: string; done: boolean };

function stepsFor(mode: StudioMode, x: StudioSummary): Step[] {
  const tier = {
    label: 'Создать тариф подписки',
    href: '/studio/tiers',
    done: x.tiers > 0,
  };
  const post = {
    label: 'Опубликовать первый пост',
    href: '/studio/post',
    done: x.publishedPosts > 0,
  };
  const course = {
    label: 'Создать курс',
    href: '/studio/course',
    done: x.courses > 0,
  };
  const publish = {
    label: 'Опубликовать курс',
    href: '/studio/courses',
    done: x.publishedCourses > 0,
  };
  if (mode === 'content') return [tier, post];
  if (mode === 'both') return [tier, post, course, publish];
  return [
    course,
    { label: 'Добавить уроки', href: '/studio/courses', done: x.lessons > 0 },
    publish,
  ];
}

/** Первые шаги автора под его выбор. Исчезают, когда всё сделано. */
export function FirstSteps({
  mode,
  summary,
}: {
  mode: StudioMode;
  summary: StudioSummary;
}) {
  const t = useT();
  const steps = stepsFor(mode, summary);
  if (steps.every((x) => x.done)) return null;
  return (
    <section className={s.panel}>
      <h2 className={s.sectionTitle}>{t('Первые шаги')}</h2>
      <ol className={s.firstSteps}>
        {steps.map((x, i) => (
          <li key={x.label}>
            <span className={x.done ? s.stepDone : s.stepMark}>
              {x.done ? '✓' : i + 1}
            </span>
            {x.done ? (
              <span>{t(x.label)}</span>
            ) : (
              <Link href={x.href}>{t(x.label)}</Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
