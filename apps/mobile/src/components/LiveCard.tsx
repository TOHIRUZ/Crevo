import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { LiveView } from '@crevo/shared';
import { t } from '../lib/i18n';
import { liveWhen, viewersText, type LiveLists } from '../lib/live';
import { useColors } from '../lib/theme';
import { Avatar } from './Avatar';

export const LIVE_RED = '#e5243b';

/** Карточка эфира: «В ЭФИРЕ» или «Анонс», автор, название. */
export function LiveCard({ live }: { live: LiveView }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => router.push(`/live/${live.id}`)}
      style={({ pressed }) => [styles.card, { opacity: pressed ? 0.8 : 1 }]}
      accessibilityRole="button"
      accessibilityLabel={`${live.title}, ${live.creator.displayName}`}
    >
      <View style={[styles.thumb, { backgroundColor: c.brand }]}>
        <Avatar
          name={live.creator.displayName}
          url={live.creator.avatarUrl}
          size={52}
        />
        <View
          style={[
            styles.badge,
            {
              backgroundColor:
                live.status === 'live' ? LIVE_RED : 'rgba(0,0,0,0.55)',
            },
          ]}
        >
          <Text style={styles.badgeText}>
            {live.status === 'live' ? `● ${t('В ЭФИРЕ')}` : t('Анонс')}
          </Text>
        </View>
        {live.locked && <Text style={styles.lock}>🔒</Text>}
      </View>
      <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
        {live.title}
      </Text>
      <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>
        {live.creator.displayName}
        {' · '}
        {live.status === 'live' && live.viewers > 0
          ? viewersText(live.viewers)
          : liveWhen(live)}
      </Text>
    </Pressable>
  );
}

/** Полка «Сейчас в эфире» (и анонсы, если нужно). Пустая не показывается. */
export function LiveShelf({
  lists,
  title,
  withUpcoming,
}: {
  lists: LiveLists | null;
  title: string;
  withUpcoming?: boolean;
}) {
  const c = useColors();
  const items = lists
    ? [...lists.live, ...(withUpcoming ? lists.upcoming : [])]
    : [];
  if (!items.length) return null;
  return (
    <View style={[styles.shelf, { borderBottomColor: c.line }]}>
      <Text style={[styles.shelfTitle, { color: c.text }]}>
        <Text style={{ color: LIVE_RED }}>● </Text>
        {title}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, paddingHorizontal: 12 }}
      >
        {items.map((l) => (
          <LiveCard key={l.id} live={l} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: 240, gap: 4 },
  thumb: {
    aspectRatio: 16 / 9,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 4,
  },
  badge: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  lock: { position: 'absolute', right: 8, bottom: 6, fontSize: 16 },
  title: { fontSize: 15, fontWeight: '700' },
  shelf: { paddingBottom: 18, marginBottom: 18, borderBottomWidth: 1, gap: 12 },
  shelfTitle: { fontSize: 19, fontWeight: '800', paddingHorizontal: 12 },
});
