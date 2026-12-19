import { StyleSheet, Text, View } from 'react-native';
import type { LiveView } from '@crevo/shared';
import { c } from '../lib/theme';
import { LIVE_RED } from '../screens/LiveScreen';
import { Focusable } from './Focusable';
import { TILE_WIDTH } from './PostTile';
import { Avatar } from './ui';

/** Карточка эфира в ряду «Сейчас в эфире». */
export function LiveTile({
  live,
  onPress,
}: {
  live: LiveView;
  onPress: () => void;
}) {
  return (
    <Focusable onPress={onPress} label={live.title} style={styles.tile}>
      <View style={[styles.cover, { backgroundColor: c.brand }]}>
        <Avatar
          name={live.creator.displayName}
          url={live.creator.avatarUrl}
          size={64}
        />
        <View
          style={[
            styles.badge,
            {
              backgroundColor:
                live.status === 'live' ? LIVE_RED : 'rgba(0,0,0,0.6)',
            },
          ]}
        >
          <Text style={styles.badgeText}>
            {live.status === 'live' ? '● В ЭФИРЕ' : 'Анонс'}
            {live.locked ? '  🔒' : ''}
          </Text>
        </View>
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {live.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {live.creator.displayName}
        </Text>
      </View>
    </Focusable>
  );
}

const styles = StyleSheet.create({
  tile: { width: TILE_WIDTH, borderRadius: 14, overflow: 'hidden' },
  cover: {
    width: '100%',
    aspectRatio: 16 / 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  badgeText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  body: { padding: 12, gap: 4, backgroundColor: c.surface },
  title: { color: c.text, fontSize: 18, fontWeight: '700' },
  meta: { color: c.muted, fontSize: 15 },
});
