import { t } from '../lib/i18n';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { CourseSummary } from '@crevo/shared';
import { coverColor, plural } from '../lib/format';
import { useColors } from '../lib/theme';

export const lessonsText = (n: number) =>
  `${n} ${plural(n, t('урок'), t('урока'), t('уроков'))}`;

/**
 * Курс в списке. Цен в приложении нет (правила App Store и Google Play):
 * закрытый курс помечен только замком.
 */
export function CourseCard({
  course,
  width,
  showAuthor = true,
}: {
  course: CourseSummary;
  width?: number;
  showAuthor?: boolean;
}) {
  const c = useColors();
  const p = course.myProgress;
  const share = p && p.total ? p.completed / p.total : 0;
  const cover = course.cover?.status === 'ready' ? course.cover.url : null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push(
          p?.nextLessonId && !course.locked
            ? `/lesson/${p.nextLessonId}`
            : `/course/${course.id}`,
        )
      }
      style={[styles.card, width ? { width } : null]}
    >
      <View style={[styles.cover, { backgroundColor: coverColor(course.id) }]}>
        {cover ? (
          <Image
            source={cover}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
        ) : (
          <Text style={styles.coverTitle} numberOfLines={3}>
            {course.title}
          </Text>
        )}
        <Text style={styles.kicker}>
          {course.locked ? `🔒 ${t('Курс')}` : t('Курс')}
        </Text>
      </View>
      {p && (
        <View style={[styles.track, { backgroundColor: c.line }]}>
          <View
            style={{
              width: `${Math.round(share * 100)}%`,
              height: '100%',
              backgroundColor: c.brand,
            }}
          />
        </View>
      )}
      <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
        {course.title}
      </Text>
      <Text style={{ color: c.muted, fontSize: 12.5 }} numberOfLines={1}>
        {[
          showAuthor ? course.creator.displayName : null,
          lessonsText(course.lessonCount),
          p ? t('пройдено {0} из {1}', p.completed, p.total) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: 6 },
  cover: {
    aspectRatio: 16 / 9,
    borderRadius: 12,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    padding: 12,
  },
  coverTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  kicker: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
    fontSize: 11,
    fontWeight: '700',
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  track: { height: 3, borderRadius: 2, overflow: 'hidden' },
  title: { fontSize: 15, fontWeight: '700' },
});
