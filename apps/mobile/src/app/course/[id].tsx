import { t } from '../../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import {
  router,
  Stack,
  useFocusEffect,
  useLocalSearchParams,
} from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CourseDetail, PollView } from '@crevo/shared';
import { Avatar } from '../../components/Avatar';
import { lessonsText } from '../../components/CourseCard';
import { PollCard } from '../../components/Poll';
import { Button, Loading, Message } from '../../components/ui';
import { api, ApiRequestError, errorText } from '../../lib/api';
import { coverColor, formatDuration } from '../../lib/format';
import { useColors } from '../../lib/theme';

/**
 * Курс: описание, прогресс и программа. Купить курс в приложении нельзя (правила магазинов),
 * поэтому у закрытого курса только пометка, без цены и ссылок на оплату. Пробные уроки открыты.
 */
export default function CourseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [polls, setPolls] = useState<PollView[]>([]);

  // Обновляем при возвращении с урока: прогресс мог измениться.
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      api<CourseDetail>(`/courses/${encodeURIComponent(id)}`)
        .then(setCourse)
        .catch(setError);
      // Опросы автора для учеников; без доступа к курсу список пустой.
      api<{ items: PollView[] }>(`/courses/${encodeURIComponent(id)}/polls`)
        .then((r) => setPolls(r.items))
        .catch(() => setPolls([]));
    }, [id]),
  );

  if (error instanceof ApiRequestError && error.status === 404)
    return (
      <Message
        title={t('Курс не найден')}
        text={t('Возможно, автор его удалил.')}
      />
    );
  if (error)
    return (
      <Message title={t('Не удалось открыть курс')} text={errorText(error)} />
    );
  if (!course) return <Loading />;

  const p = course.myProgress;
  const first = course.modules.flatMap((m) => m.lessons).find((l) => !l.locked);
  const next = p?.nextLessonId ?? null;
  const cover = course.cover?.status === 'ready' ? course.cover.url : null;
  let n = 0;

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.wrap}
    >
      <Stack.Screen options={{ title: '' }} />
      <View style={[styles.cover, { backgroundColor: coverColor(course.id) }]}>
        {cover && (
          <Image
            source={cover}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        )}
      </View>
      <View style={styles.inner}>
        <Text style={[styles.kicker, { color: c.brand }]}>
          {t('Онлайн-курс')}
        </Text>
        <Text style={[styles.title, { color: c.text }]}>{course.title}</Text>
        <Pressable
          style={styles.by}
          onPress={() => router.push(`/c/${course.creator.handle}`)}
        >
          <Avatar
            name={course.creator.displayName}
            url={course.creator.avatarUrl}
            size={30}
          />
          <Text style={{ color: c.text, fontWeight: '700' }}>
            {course.creator.displayName}
          </Text>
        </Pressable>
        <Text style={{ color: c.muted }}>
          {lessonsText(course.lessonCount)}
          {course.totalDurationSec
            ? ` · ${formatDuration(course.totalDurationSec)}`
            : ''}
        </Text>

        {course.locked ? (
          <View style={[styles.box, { backgroundColor: c.surfaceAlt }]}>
            <Text style={{ fontSize: 22 }}>🔒</Text>
            <Text style={[styles.boxTitle, { color: c.text }]}>
              {course.access === 'tier'
                ? t('Курс для тарифа «{0}» и выше', course.minTier?.title ?? '')
                : course.access === 'subscribers'
                  ? t('Курс для подписчиков автора')
                  : t('Платный курс')}
            </Text>
            <Text style={{ color: c.muted, textAlign: 'center' }}>
              {t(
                'Если вы уже купили курс или подписаны, войдите тем же аккаунтом. Пробные уроки открыты всем.',
              )}
            </Text>
            {first && (
              <Button
                title={t('Смотреть пробный урок')}
                variant="secondary"
                onPress={() => router.push(`/lesson/${first.id}`)}
              />
            )}
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {p && (
              <View style={styles.progress}>
                <View style={[styles.track, { backgroundColor: c.line }]}>
                  <View
                    style={{
                      width: `${Math.round((p.completed / Math.max(p.total, 1)) * 100)}%`,
                      height: '100%',
                      backgroundColor: c.brand,
                    }}
                  />
                </View>
                <Text style={{ color: c.text, fontWeight: '700' }}>
                  {t('{0} из {1}', p.completed, p.total)}
                </Text>
              </View>
            )}
            {p && !next && (
              <Text style={{ color: '#1f9d55', fontWeight: '700' }}>
                ✓ {t('Курс пройден. Поздравляем!')}
              </Text>
            )}
            {(next ?? first?.id) && (
              <Button
                title={
                  p
                    ? next
                      ? t('Продолжить обучение')
                      : t('Пересмотреть')
                    : t('Начать обучение')
                }
                onPress={() => router.push(`/lesson/${next ?? first!.id}`)}
              />
            )}
          </View>
        )}

        {course.description ? (
          <Text style={[styles.desc, { color: c.text }]}>
            {course.description}
          </Text>
        ) : null}

        {polls.length > 0 && (
          <>
            <Text style={[styles.h2, { color: c.text }]}>{t('Опросы')}</Text>
            <View style={{ gap: 12 }}>
              {polls.map((poll) => (
                <PollCard key={poll.id} poll={poll} />
              ))}
            </View>
          </>
        )}

        <Text style={[styles.h2, { color: c.text }]}>
          {t('Программа курса')}
        </Text>
        {course.modules.map((m) => (
          <View key={m.id} style={[styles.module, { borderColor: c.line }]}>
            <Text
              style={[
                styles.moduleTitle,
                { color: c.text, backgroundColor: c.surfaceAlt },
              ]}
            >
              {m.title}
            </Text>
            {m.lessons.map((l) => {
              n++;
              const done = l.myProgress?.completed;
              return (
                <Pressable
                  key={l.id}
                  disabled={l.locked}
                  onPress={() => router.push(`/lesson/${l.id}`)}
                  style={[styles.lesson, { borderTopColor: c.line }]}
                >
                  <View
                    style={[
                      styles.num,
                      done
                        ? { backgroundColor: '#1f9d55' }
                        : { borderWidth: 1, borderColor: c.lineStrong },
                    ]}
                  >
                    <Text
                      style={{
                        color: done ? '#fff' : c.text,
                        fontWeight: '700',
                        fontSize: 12,
                      }}
                    >
                      {done ? '✓' : n}
                    </Text>
                  </View>
                  <Text
                    style={{
                      flex: 1,
                      color: l.locked ? c.muted : c.text,
                      fontSize: 15,
                    }}
                  >
                    {l.title}
                  </Text>
                  {l.isPreview && course.locked ? (
                    <Text
                      style={{
                        color: c.brand,
                        fontSize: 12,
                        fontWeight: '700',
                      }}
                    >
                      {t('Пробный')}
                    </Text>
                  ) : null}
                  {l.hasQuiz || l.hasHomework ? (
                    <Text style={{ color: c.muted, fontSize: 12 }}>
                      {[
                        l.hasQuiz ? t('тест') : '',
                        l.hasHomework ? t('ДЗ') : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  ) : null}
                  {l.durationSec ? (
                    <Text style={{ color: c.muted, fontSize: 12 }}>
                      {formatDuration(l.durationSec)}
                    </Text>
                  ) : null}
                  {l.locked && (
                    <Ionicons
                      name="lock-closed-outline"
                      size={15}
                      color={c.muted}
                    />
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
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
  cover: { aspectRatio: 16 / 9, width: '100%' },
  inner: { padding: 16, gap: 12 },
  kicker: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  title: { fontSize: 24, fontWeight: '800' },
  by: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  box: { alignItems: 'center', gap: 8, padding: 18, borderRadius: 14 },
  boxTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  desc: { fontSize: 15, lineHeight: 22 },
  h2: { fontSize: 19, fontWeight: '800', marginTop: 8 },
  module: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  moduleTitle: { padding: 12, fontWeight: '800', fontSize: 15 },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  num: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
