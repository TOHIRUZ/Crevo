import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import type { CourseSummary } from '@crevo/shared';
import { plural } from '../lib/format';
import { c } from '../lib/theme';
import { Focusable } from './Focusable';
import { TILE_WIDTH } from './PostTile';

export const lessonsText = (n: number) =>
  `${n} ${plural(n, 'урок', 'урока', 'уроков')}`;

/** Курс в сетке: обложка, название, автор, прогресс. Цен на ТВ нет. */
export function CourseTile({
  course,
  onPress,
  autoFocus,
}: {
  course: CourseSummary;
  onPress: () => void;
  autoFocus?: boolean;
}) {
  const p = course.myProgress;
  const cover = course.cover?.status === 'ready' ? course.cover.url : null;
  return (
    <Focusable
      onPress={onPress}
      autoFocus={autoFocus}
      label={course.title}
      style={[styles.tile, { width: TILE_WIDTH + 40 }]}
    >
      <View style={styles.cover}>
        {cover ? (
          <Image
            source={cover}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : (
          <Text style={styles.stub} numberOfLines={3}>
            {course.title}
          </Text>
        )}
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {course.locked ? '🔒 Курс' : '🎓 Курс'}
          </Text>
        </View>
        {p ? (
          <View style={styles.track}>
            <View
              style={[
                styles.bar,
                {
                  width: `${Math.round((p.completed / Math.max(p.total, 1)) * 100)}%`,
                },
              ]}
            />
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {course.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[
            course.creator.displayName,
            lessonsText(course.lessonCount),
            p ? `пройдено ${p.completed} из ${p.total}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
    </Focusable>
  );
}

const styles = StyleSheet.create({
  tile: { backgroundColor: c.surface, overflow: 'hidden' },
  cover: {
    aspectRatio: 16 / 9,
    width: '100%',
    justifyContent: 'flex-end',
    overflow: 'hidden',
    backgroundColor: c.brand,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  stub: { color: '#fff', fontSize: 20, fontWeight: '800', padding: 16 },
  badge: {
    position: 'absolute',
    left: 10,
    top: 10,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 5,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  bar: { height: 5, backgroundColor: c.brand2 },
  body: { padding: 12, gap: 4, minHeight: 78 },
  title: { color: c.text, fontSize: 17, fontWeight: '600', lineHeight: 22 },
  meta: { color: c.muted, fontSize: 13 },
});
