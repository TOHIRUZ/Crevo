import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PostView } from '@crevo/shared';
import type { CreatorRef } from '../lib/api';
import { audienceText, dateText, mediaSummary } from '../lib/format';
import { useColors } from '../lib/theme';
import { Avatar } from './Avatar';
import { LockedBox } from './LockedBox';
import { MediaCover } from './PostMedia';
import { Reactions } from './Reactions';

type Props = {
  post: PostView;
  /** Показать автора над постом (в ленте). */
  creator?: CreatorRef;
};

/** Карточка поста в ленте и на странице автора. Нажатие открывает пост целиком. */
export function PostCard({ post, creator }: Props) {
  const c = useColors();
  const media = mediaSummary(post.mediaCount);
  const open = () => router.push(`/post/${post.id}`);
  return (
    <View
      style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }]}
    >
      {creator && (
        <Pressable
          onPress={() => router.push(`/c/${creator.handle}`)}
          style={styles.by}
        >
          <Avatar
            name={creator.displayName}
            url={creator.avatarUrl}
            size={32}
          />
          <Text style={[styles.byName, { color: c.text }]} numberOfLines={1}>
            {creator.displayName}
          </Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>
            · {dateText(post.publishedAt)}
          </Text>
        </Pressable>
      )}
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={post.title}
      >
        <View style={styles.inner}>
          <Text style={[styles.title, { color: c.text }]}>{post.title}</Text>
          <View style={styles.meta}>
            {!creator && (
              <Text style={{ color: c.muted, fontSize: 13 }}>
                {dateText(post.publishedAt)}
              </Text>
            )}
            <Badge text={audienceText(post)} />
            {media ? <Badge text={media} /> : null}
          </View>
          {post.teaser ? (
            <Text style={[styles.teaser, { color: c.text }]} numberOfLines={4}>
              {post.teaser}
            </Text>
          ) : null}
        </View>
        {post.locked ? (
          <LockedBox post={post} />
        ) : (
          <>
            <MediaCover media={post.media} count={post.media.length} />
            {post.body && !post.media.length ? (
              <Text style={[styles.body, { color: c.text }]} numberOfLines={6}>
                {post.body}
              </Text>
            ) : null}
          </>
        )}
      </Pressable>
      <Reactions post={post} onComments={open} />
    </View>
  );
}

export function Badge({ text }: { text: string }) {
  const c = useColors();
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: c.surfaceAlt, borderColor: c.line },
      ]}
    >
      <Text style={{ color: c.muted, fontSize: 12 }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  by: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  byName: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  inner: { padding: 16, gap: 8 },
  title: { fontSize: 18, fontWeight: '700', lineHeight: 24 },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  teaser: { fontSize: 15, lineHeight: 21 },
  body: {
    fontSize: 15,
    lineHeight: 21,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
});
