import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { PostStats, PostView } from '@crevo/shared';
import { Avatar } from '../../components/Avatar';
import { Comments } from '../../components/Comments';
import { LockedBox } from '../../components/LockedBox';
import { Badge } from '../../components/PostCard';
import { PostMedia } from '../../components/PostMedia';
import { Reactions } from '../../components/Reactions';
import { Loading, Message } from '../../components/ui';
import {
  api,
  ApiRequestError,
  errorText,
  type CreatorRef,
} from '../../lib/api';
import { audienceText, dateText } from '../../lib/format';
import { useColors } from '../../lib/theme';

/** Пост целиком: текст, фото и видео. Свежие подписанные ссылки на медиа берём при каждом открытии. */
export default function PostScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [post, setPost] = useState<
    (PostView & { creator?: CreatorRef }) | null
  >(null);
  const [error, setError] = useState<unknown>(null);
  const [stats, setStats] = useState<PostStats | null>(null);

  useEffect(() => {
    if (!id) return;
    api<PostView & { creator?: CreatorRef }>(`/posts/${encodeURIComponent(id)}`)
      .then((p) => {
        setPost(p);
        setStats(p.stats);
      })
      .catch(setError);
  }, [id]);

  if (error instanceof ApiRequestError && error.status === 404) {
    return (
      <Message
        title="Пост не найден"
        text="Его удалили или ещё не опубликовали."
      />
    );
  }
  if (error)
    return <Message title="Не удалось открыть пост" text={errorText(error)} />;
  if (!post) return <Loading />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}
    >
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
      >
        <Stack.Screen options={{ title: post.creator?.displayName ?? '' }} />
        <View style={styles.inner}>
          {post.creator && (
            <Pressable
              onPress={() => router.push(`/c/${post.creator!.handle}`)}
              style={styles.by}
            >
              <Avatar
                name={post.creator.displayName}
                url={post.creator.avatarUrl}
                size={36}
              />
              <View>
                <Text
                  style={{ color: c.text, fontWeight: '600', fontSize: 15 }}
                >
                  {post.creator.displayName}
                </Text>
                <Text style={{ color: c.muted, fontSize: 13 }}>
                  {dateText(post.publishedAt)}
                </Text>
              </View>
            </Pressable>
          )}
          <Text style={[styles.title, { color: c.text }]}>{post.title}</Text>
          <View style={styles.meta}>
            {!post.creator && (
              <Text style={{ color: c.muted, fontSize: 13 }}>
                {dateText(post.publishedAt)}
              </Text>
            )}
            <Badge text={audienceText(post)} />
          </View>
          {post.teaser ? (
            <Text style={[styles.text, { color: c.text }]}>{post.teaser}</Text>
          ) : null}
        </View>
        {post.locked ? (
          <LockedBox post={post} />
        ) : (
          <>
            {post.media.length > 0 && <PostMedia media={post.media} />}
            {post.body ? (
              <View style={styles.inner}>
                <Text style={[styles.text, { color: c.text }]} selectable>
                  {post.body}
                </Text>
              </View>
            ) : null}
          </>
        )}
        <Reactions post={post} stats={stats ?? post.stats} onStats={setStats} />
        {!post.locked && (
          <Comments
            postId={post.id}
            onCountChange={(d) =>
              setStats(
                (s) => s && { ...s, comments: Math.max(0, s.comments + d) },
              )
            }
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingBottom: 40,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  inner: { padding: 16, gap: 10 },
  by: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 24, fontWeight: '700', lineHeight: 30 },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  text: { fontSize: 16, lineHeight: 24 },
});
