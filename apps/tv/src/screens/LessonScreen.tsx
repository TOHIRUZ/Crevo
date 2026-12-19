import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LessonView } from '@crevo/shared';
import { Focusable, TvButton } from '../components/Focusable';
import { Loading, Message } from '../components/ui';
import { api, ApiRequestError, errorText } from '../lib/api';
import { useIsActive, useNav } from '../lib/nav';
import { c, SAFE } from '../lib/theme';

/** Урок на ТВ: «Смотреть» открывает видео с того места, где остановился; «Пройден» и «Следующий урок». */
export function LessonScreen({ id }: { id: string }) {
  const { push, back } = useNav();
  const active = useIsActive();
  const [lessonId, setLessonId] = useState(id);
  const [lesson, setLesson] = useState<LessonView | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!active) return;
    api<LessonView>(`/lessons/${encodeURIComponent(lessonId)}`)
      .then(setLesson)
      .catch(setError);
  }, [lessonId, active]);

  if (error instanceof ApiRequestError && error.status === 404)
    return (
      <Message title="Урок не найден" text="Возможно, автор его удалил." />
    );
  if (error)
    return <Message title="Не удалось открыть урок" text={errorText(error)} />;
  if (!lesson || lesson.id !== lessonId) return <Loading />;

  const video = lesson.media.find(
    (m) => m.kind === 'video' && m.status === 'ready',
  );
  const pr = lesson.myProgress;
  const startAt =
    pr && !pr.completed && pr.positionSec >= 5 ? pr.positionSec : 0;
  const done = Boolean(pr?.completed);
  const mark = (value: boolean) =>
    api(`/lessons/${lesson.id}/progress`, {
      method: 'PUT',
      body: { completed: value },
    })
      .then(() =>
        setLesson({
          ...lesson,
          myProgress: {
            positionSec: pr?.positionSec ?? 0,
            durationSec: pr?.durationSec ?? null,
            completed: value,
          },
        }),
      )
      .catch(setError);
  const paragraphs = (lesson.body ?? '')
    .split(/\n{2,}/)
    .filter((p) => p.trim());

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.kicker}>
        Урок {lesson.number} из {lesson.total} · {lesson.course.title}
      </Text>
      <Text style={styles.title}>{lesson.title}</Text>
      {lesson.locked ? (
        <Text style={styles.text}>
          🔒 Урок откроется после покупки курса или подписки на сайте crevo.uz.
        </Text>
      ) : (
        <View style={styles.row}>
          {video && (
            <TvButton
              autoFocus
              title={startAt ? 'Продолжить видео' : 'Смотреть видео'}
              onPress={() =>
                push({
                  name: 'player',
                  media: video,
                  title: lesson.title,
                  startAt,
                  progressLessonId: lesson.id,
                })
              }
            />
          )}
          <TvButton
            autoFocus={!video}
            variant="secondary"
            title={done ? '✓ Пройден' : 'Отметить пройденным'}
            onPress={() => void mark(!done)}
          />
          {lesson.nextLessonId && (
            <TvButton
              variant="secondary"
              title="Следующий урок"
              onPress={() => {
                if (!done) void mark(true);
                setLessonId(lesson.nextLessonId!);
              }}
            />
          )}
          <TvButton
            variant="secondary"
            title="К программе"
            onPress={() => back()}
          />
        </View>
      )}
      {paragraphs.map((p, i) => (
        <Focusable key={i} radius={8} scale={1} style={{ padding: 6 }}>
          <Text style={styles.text}>{p}</Text>
        </Focusable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: SAFE, gap: 18 },
  kicker: { color: c.muted, fontSize: 17 },
  title: { color: c.text, fontSize: 34, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  text: { color: c.text, fontSize: 20, lineHeight: 30, maxWidth: 1100 },
});
