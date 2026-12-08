import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import type { PostView } from '@crevo/shared';
import type { CreatorRef } from '../lib/api';
import {
  dateText,
  formatDuration,
  mediaSummary,
  watchedFraction,
} from '../lib/format';
import { c } from '../lib/theme';
import { Focusable } from './Focusable';

export const TILE_WIDTH = 260;

/** Карточка поста в сетке: обложка 16:9, название, автор. Закрытый пост с замком. */
export function PostTile({
  post,
  creator,
  onPress,
  autoFocus,
  width = TILE_WIDTH,
}: {
  post: PostView;
  creator?: CreatorRef;
  onPress: () => void;
  autoFocus?: boolean;
  width?: number;
}) {
  const first = post.media.find((m) => m.status === 'ready');
  const cover = first
    ? first.kind === 'image'
      ? first.url
      : first.posterUrl
    : null;
  const hasVideo = post.mediaCount.video > 0;
  const watched = post.locked ? null : watchedFraction(post);
  return (
    <Focusable
      onPress={onPress}
      autoFocus={autoFocus}
      label={post.title}
      style={[styles.tile, { width }]}
    >
      <View style={[styles.cover, { backgroundColor: c.surfaceAlt }]}>
        {cover ? (
          <Image
            source={cover}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
        ) : (
          <Text style={styles.stubText} numberOfLines={3}>
            {post.teaser || post.title}
          </Text>
        )}
        {post.locked ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>🔒 Для подписчиков</Text>
          </View>
        ) : hasVideo ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>▶ Видео</Text>
          </View>
        ) : null}
        {post.videoDurationSec ? (
          <View style={styles.duration}>
            <Text style={styles.badgeText}>
              {formatDuration(post.videoDurationSec)}
            </Text>
          </View>
        ) : null}
        {watched != null ? (
          <View style={styles.track}>
            <View
              style={[styles.bar, { width: `${Math.round(watched * 100)}%` }]}
            />
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {post.title}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {[
            creator?.displayName,
            dateText(post.publishedAt),
            mediaSummary(post.mediaCount),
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
    justifyContent: 'center',
    overflow: 'hidden',
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
  },
  stubText: { color: c.muted, fontSize: 15, padding: 16, lineHeight: 21 },
  badge: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    backgroundColor: 'rgba(0,0,0,0.65)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  duration: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    backgroundColor: 'rgba(0,0,0,0.75)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  // Сколько уже просмотрено: красная полоска снизу обложки, как на видеоплатформах.
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 5,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  bar: { height: 5, backgroundColor: c.brand2 },
  badgeText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  body: { padding: 12, gap: 4, minHeight: 78 },
  title: { color: c.text, fontSize: 17, fontWeight: '600', lineHeight: 22 },
  meta: { color: c.muted, fontSize: 13 },
});
