import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CourseDetail } from '@crevo/shared';
import { Focusable, TvButton } from '../components/Focusable';
import { lessonsText } from '../components/CourseTile';
import { Loading, Message } from '../components/ui';
import { api, ApiRequestError, errorText } from '../lib/api';
import { formatDuration } from '../lib/format';
import { useIsActive, useNav } from '../lib/nav';
import { c, SAFE } from '../lib/theme';

/** Курс на ТВ: прогресс, «Продолжить» и список уроков. Закрытые уроки с замком, без покупки. */
export function CourseScreen({ id }: { id: string }) {
  const { push } = useNav();
  const active = useIsActive();
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [error, setError] = useState<unknown>(null);

  // Заново при возвращении с урока: прогресс мог измениться.
  useEffect(() => {
    if (!active) return;
    api<CourseDetail>(`/courses/${encodeURIComponent(id)}`)
      .then(setCourse)
      .catch(setError);
  }, [id, active]);

  if (error instanceof ApiRequestError && error.status === 404)
    return (
      <Message title="Курс не найден" text="Возможно, автор его удалил." />
    );
  if (error)
    return <Message title="Не удалось открыть курс" text={errorText(error)} />;
  if (!course) return <Loading />;

  const p = course.myProgress;
  const first = course.modules.flatMap((m) => m.lessons).find((l) => !l.locked);
  const next = p?.nextLessonId ?? first?.id ?? null;
  let n = 0;
  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.kicker}>
        ОНЛАЙН-КУРС · {course.creator.displayName}
      </Text>
      <Text style={styles.title}>{course.title}</Text>
      <Text style={styles.meta}>
        {lessonsText(course.lessonCount)}
        {p ? ` · пройдено ${p.completed} из ${p.total}` : ''}
      </Text>
      {course.locked ? (
        <Text style={styles.note}>
          🔒 Курс открывается после покупки или подписки на сайте crevo.uz.
          Пробные уроки можно смотреть уже сейчас.
        </Text>
      ) : null}
      {next ? (
        <View style={{ flexDirection: 'row' }}>
          <TvButton
            autoFocus
            title={
              p
                ? p.nextLessonId
                  ? 'Продолжить обучение'
                  : 'Пересмотреть'
                : course.locked
                  ? 'Пробный урок'
                  : 'Начать обучение'
            }
            onPress={() => push({ name: 'lesson', id: next })}
          />
        </View>
      ) : null}
      {course.modules.map((m) => (
        <View key={m.id} style={{ gap: 8 }}>
          <Text style={styles.module}>{m.title}</Text>
          {m.lessons.map((l) => {
            n++;
            const done = l.myProgress?.completed;
            return (
              <Focusable
                key={l.id}
                radius={12}
                scale={1.01}
                onPress={
                  l.locked
                    ? undefined
                    : () => push({ name: 'lesson', id: l.id })
                }
                style={styles.lesson}
              >
                <Text style={[styles.num, done && { color: '#3ddc84' }]}>
                  {done ? '✓' : n}
                </Text>
                <Text
                  style={[styles.lessonTitle, l.locked && { color: c.muted }]}
                >
                  {l.title}
                </Text>
                <Text style={styles.meta}>
                  {l.locked
                    ? '🔒'
                    : l.durationSec
                      ? formatDuration(l.durationSec)
                      : ''}
                </Text>
              </Focusable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: SAFE, gap: 18 },
  kicker: { color: c.brand, fontSize: 16, fontWeight: '700', letterSpacing: 1 },
  title: { color: c.text, fontSize: 38, fontWeight: '800' },
  meta: { color: c.muted, fontSize: 17 },
  note: { color: c.text, fontSize: 18, lineHeight: 26, maxWidth: 900 },
  module: { color: c.text, fontSize: 22, fontWeight: '700', marginTop: 12 },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: c.surface,
  },
  num: {
    width: 32,
    color: c.muted,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  lessonTitle: { flex: 1, color: c.text, fontSize: 19 },
});
