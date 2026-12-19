import { t } from '../../lib/i18n';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LessonView } from '@crevo/shared';
import { LessonTasks } from '../../components/LessonTasks';
import { PostMedia } from '../../components/PostMedia';
import { Button, Loading, Message } from '../../components/ui';
import { type TimeEvent, VideoPlayer } from '../../components/VideoPlayer';
import { api, ApiRequestError, errorText } from '../../lib/api';
import { formatDuration } from '../../lib/format';
import { useColors } from '../../lib/theme';

/** Урок курса: видео с того места, где остановился, текст, «Пройден» и «Следующий урок». */
export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [lesson, setLesson] = useState<LessonView | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (!id) return;
    setLesson(null);
    api<LessonView>(`/lessons/${encodeURIComponent(id)}`)
      .then(setLesson)
      .catch(setError);
  }, [id]);
  if (error instanceof ApiRequestError && error.status === 404)
    return (
      <Message
        title={t('Урок не найден')}
        text={t('Возможно, автор его удалил.')}
      />
    );
  if (error)
    return (
      <Message title={t('Не удалось открыть урок')} text={errorText(error)} />
    );
  if (!lesson) return <Loading />;
  return <Lesson key={lesson.id} lesson={lesson} />;
}

function Lesson({ lesson }: { lesson: LessonView }) {
  const c = useColors();
  const [done, setDone] = useState(Boolean(lesson.myProgress?.completed));
  const [saving, setSaving] = useState(false);
  const lastSent = useRef(0);
  const pr = lesson.myProgress;
  const [startAt] = useState(() =>
    pr && !pr.completed && pr.positionSec >= 5 ? pr.positionSec : 0,
  );
  const video = lesson.locked
    ? undefined
    : lesson.media.find((m) => m.kind === 'video' && m.status === 'ready');
  const rest = video
    ? lesson.media.filter((m) => m.id !== video.id)
    : lesson.media;

  useEffect(() => {
    // Урок без видео сразу считается начатым: курс появится в «Моих курсах».
    if (!lesson.locked && !video)
      void api(`/lessons/${lesson.id}/progress`, {
        method: 'PUT',
        body: { positionSec: 0 },
      }).catch(() => undefined);
  }, [lesson.id, lesson.locked, video]);

  const report = useCallback(
    (positionSec: number, durationSec: number | null, event: TimeEvent) => {
      const now = Date.now();
      if (event === 'tick' && now - lastSent.current < 9_000) return;
      lastSent.current = now;
      if (durationSec && positionSec >= durationSec * 0.9) setDone(true);
      void api(`/lessons/${lesson.id}/progress`, {
        method: 'PUT',
        body: { positionSec, durationSec },
      }).catch(() => undefined);
    },
    [lesson.id],
  );

  async function mark(value: boolean) {
    setSaving(true);
    try {
      await api(`/lessons/${lesson.id}/progress`, {
        method: 'PUT',
        body: { completed: value },
      });
      setDone(value);
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.wrap}
    >
      <Stack.Screen
        options={{ title: t('Урок {0} из {1}', lesson.number, lesson.total) }}
      />
      {lesson.locked ? (
        <View style={[styles.locked, { backgroundColor: c.surfaceAlt }]}>
          <Text style={{ fontSize: 28 }}>🔒</Text>
          <Text style={[styles.lockedTitle, { color: c.text }]}>
            {lesson.course.access === 'tier'
              ? t(
                  'Урок доступен на тарифе «{0}» и выше',
                  lesson.course.minTier?.title ?? '',
                )
              : lesson.course.access === 'subscribers'
                ? t('Урок доступен подписчикам автора')
                : t('Урок доступен тем, кто купил курс')}
          </Text>
        </View>
      ) : video ? (
        <View>
          <VideoPlayer
            media={video}
            startAt={startAt}
            autoPlay
            onTime={report}
          />
          {startAt > 0 && (
            <Text style={{ color: c.muted, fontSize: 12, padding: 8 }}>
              {t('Продолжаем с {0}', formatDuration(startAt))}
            </Text>
          )}
        </View>
      ) : null}
      <View style={styles.inner}>
        <Text style={{ color: c.muted, fontSize: 13 }}>
          {lesson.course.title} · {lesson.moduleTitle}
        </Text>
        <Text style={[styles.title, { color: c.text }]}>{lesson.title}</Text>
        {!lesson.locked && (
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Button
                title={done ? `✓ ${t('Пройден')}` : t('Отметить пройденным')}
                variant="secondary"
                loading={saving}
                onPress={() => void mark(!done)}
              />
            </View>
            {lesson.nextLessonId && (
              <View style={{ flex: 1 }}>
                <Button
                  title={t('Следующий урок')}
                  onPress={() => {
                    if (!done) void mark(true);
                    router.replace(`/lesson/${lesson.nextLessonId}`);
                  }}
                />
              </View>
            )}
          </View>
        )}
        {lesson.body ? (
          <Text style={[styles.body, { color: c.text }]} selectable>
            {lesson.body}
          </Text>
        ) : null}
      </View>
      {rest.length > 0 && <PostMedia media={rest} />}
      <View style={styles.inner}>
        <LessonTasks lesson={lesson} onCompleted={() => setDone(true)} />
      </View>
      <View style={styles.inner}>
        <Button
          title={t('Программа курса')}
          variant="secondary"
          onPress={() => router.push(`/course/${lesson.courseId}`)}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingBottom: 40,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  inner: { padding: 16, gap: 12 },
  title: { fontSize: 21, fontWeight: '800' },
  row: { flexDirection: 'row', gap: 10 },
  body: { fontSize: 15, lineHeight: 22 },
  locked: {
    aspectRatio: 16 / 9,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 20,
  },
  lockedTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
