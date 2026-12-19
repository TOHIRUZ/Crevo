import { t } from '../../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { PostStats } from '@crevo/shared';
import { Avatar } from '../../components/Avatar';
import { Comments } from '../../components/Comments';
import { Badge } from '../../components/PostCard';
import { PostMedia } from '../../components/PostMedia';
import { PollCard } from '../../components/Poll';
import { Reactions } from '../../components/Reactions';
import { ReportSheet, type ReportTarget } from '../../components/ReportSheet';
import { Thumb } from '../../components/Thumb';
import { Loading, Message } from '../../components/ui';
import { VideoCard } from '../../components/VideoCard';
import { type TimeEvent, VideoPlayer } from '../../components/VideoPlayer';
import { api, ApiRequestError, errorText, type FeedItem } from '../../lib/api';
import { WEB_URL } from '../../lib/config';
import {
  audienceText,
  formatDuration,
  resumeFrom,
  timeAgo,
  viewsText,
} from '../../lib/format';
import { useDownloads } from '../../lib/downloads';
import { useColors } from '../../lib/theme';
import { useWatchLater } from '../../lib/useWatchLater';

/**
 * Экран просмотра: видео сверху (с того места, где зритель остановился), название, автор,
 * оценки, «Смотреть позже», описание, комментарии и «Следующее».
 * Свежие подписанные ссылки на медиа берём при каждом открытии.
 */
export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [post, setPost] = useState<FeedItem | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!id) return;
    api<FeedItem>(`/posts/${encodeURIComponent(id)}`)
      .then((p) => {
        setPost(p);
        // Открытый пост попадает в историю (позицию видео не трогаем).
        if (!p.locked)
          void api(`/posts/${p.id}/progress`, {
            method: 'PUT',
            body: { positionSec: p.stats.myProgress?.positionSec ?? 0 },
          }).catch(() => undefined);
      })
      .catch(setError);
  }, [id]);

  if (error instanceof ApiRequestError && error.status === 404) {
    return (
      <Message
        title={t('Пост не найден')}
        text={t('Его удалили или ещё не опубликовали.')}
      />
    );
  }
  if (error)
    return (
      <Message title={t('Не удалось открыть пост')} text={errorText(error)} />
    );
  if (!post) return <Loading />;
  return <Watch key={post.id} post={post} />;
}

function Watch({ post }: { post: FeedItem }) {
  const c = useColors();
  const [stats, setStats] = useState<PostStats>(post.stats);
  const [related, setRelated] = useState<FeedItem[]>([]);
  const [complaint, setComplaint] = useState<ReportTarget | null>(null);
  const [startAt] = useState(() => resumeFrom(post));
  const later = useWatchLater(post.id, post.stats.inWatchLater);
  const downloads = useDownloads();
  const downloaded = downloads.entries.some((e) => e.postId === post.id);
  const downloading = downloads.progress[post.id];
  const lastSent = useRef(0);

  useEffect(() => {
    api<{ items: FeedItem[] }>(`/posts/${post.id}/related`)
      .then((r) => setRelated(r.items))
      .catch(() => setRelated([]));
  }, [post.id]);

  const report = useCallback(
    (positionSec: number, durationSec: number | null, event: TimeEvent) => {
      const now = Date.now();
      if (event === 'tick' && now - lastSent.current < 9_000) return;
      lastSent.current = now;
      void api(`/posts/${post.id}/progress`, {
        method: 'PUT',
        body: { positionSec, durationSec },
      }).catch(() => undefined);
    },
    [post.id],
  );

  const video = post.locked
    ? undefined
    : post.media.find((m) => m.kind === 'video' && m.status === 'ready');
  const rest = video ? post.media.filter((m) => m.id !== video.id) : post.media;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}
    >
      <Stack.Screen options={{ title: '' }} />
      <ReportSheet target={complaint} onClose={() => setComplaint(null)} />
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
      >
        {post.locked ? (
          <Thumb post={post} radius={0} />
        ) : video ? (
          <View>
            <VideoPlayer
              media={video}
              startAt={startAt}
              autoPlay
              onTime={report}
            />
            {startAt > 0 && (
              <Text style={[styles.resume, { color: c.muted }]}>
                {t('Продолжаем с {0}', formatDuration(startAt))}
              </Text>
            )}
          </View>
        ) : null}

        <View style={styles.inner}>
          <Text style={[styles.title, { color: c.text }]}>{post.title}</Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>
            {viewsText(stats.views)} · {timeAgo(post.publishedAt)}
          </Text>

          <Pressable
            onPress={() => router.push(`/c/${post.creator.handle}`)}
            style={styles.by}
          >
            <Avatar
              name={post.creator.displayName}
              url={post.creator.avatarUrl}
              size={38}
            />
            <View style={{ flex: 1 }}>
              <Text style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>
                {post.creator.displayName}
              </Text>
              <Text style={{ color: c.muted, fontSize: 12.5 }}>
                @{post.creator.handle}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.muted} />
          </Pressable>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.actions}
          >
            <Reactions post={post} stats={stats} onStats={setStats} bare />
            <Chip
              icon={later.saved ? 'time' : 'time-outline'}
              label={later.saved ? t('Сохранено') : t('Смотреть позже')}
              active={later.saved}
              onPress={() => void later.toggle()}
            />
            {video && downloads.supported && (
              <Chip
                icon={
                  downloaded
                    ? 'checkmark-circle'
                    : downloading !== undefined
                      ? 'cloud-download'
                      : 'download-outline'
                }
                label={
                  downloaded
                    ? t('Скачано')
                    : downloading !== undefined
                      ? `${Math.round(downloading * 100)}%`
                      : t('Скачать')
                }
                active={downloaded}
                onPress={() => {
                  if (downloading !== undefined) return;
                  if (downloaded) {
                    Alert.alert(t('Удалить с телефона?'), post.title, [
                      { text: t('Отмена'), style: 'cancel' },
                      {
                        text: t('Удалить'),
                        style: 'destructive',
                        onPress: () => void downloads.remove(post.id),
                      },
                    ]);
                    return;
                  }
                  downloads
                    .download(post)
                    .catch((err: unknown) =>
                      Alert.alert(t('Не удалось скачать'), errorText(err)),
                    );
                }}
              />
            )}
            <Chip
              icon="share-outline"
              label={t('Поделиться')}
              onPress={() =>
                void Share.share({
                  message: `${post.title}\n${WEB_URL}/p/${post.id}`,
                })
              }
            />
            <Chip
              icon="flag-outline"
              label={t('Пожаловаться')}
              onPress={() => setComplaint({ postId: post.id })}
            />
          </ScrollView>

          <View style={[styles.desc, { backgroundColor: c.surfaceAlt }]}>
            <View style={styles.meta}>
              <Badge text={audienceText(post)} />
            </View>
            {post.teaser ? (
              <Text style={[styles.text, { color: c.text }]}>
                {post.teaser}
              </Text>
            ) : null}
            {post.body && post.body !== post.teaser ? (
              <Text style={[styles.text, { color: c.text }]} selectable>
                {post.body}
              </Text>
            ) : null}
          </View>
        </View>

        {post.poll && (
          <View style={{ paddingHorizontal: 16, marginTop: 12 }}>
            <PollCard key={post.poll.id} poll={post.poll} />
          </View>
        )}

        {!post.locked && (rest.length > 0 || post.embeds.length > 0) && (
          <PostMedia
            media={rest}
            embeds={post.embeds}
            imageLayout={post.imageLayout}
            slideSec={post.slideSec}
          />
        )}

        {!post.locked && (
          <Comments
            postId={post.id}
            onCountChange={(d) =>
              setStats((s) => ({ ...s, comments: Math.max(0, s.comments + d) }))
            }
          />
        )}

        {related.length > 0 && (
          <View style={{ marginTop: 12 }}>
            <Text style={[styles.next, { color: c.text }]}>
              {t('Следующее')}
            </Text>
            {related.map((r) => (
              <VideoCard key={r.id} post={r} layout="row" />
            ))}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Chip({
  icon,
  label,
  active,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: c.surfaceAlt,
          borderColor: c.line,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={18} color={active ? c.brand : c.text} />
      <Text
        style={{
          color: active ? c.brand : c.text,
          fontWeight: '600',
          fontSize: 14,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingBottom: 40,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  inner: { padding: 14, gap: 10 },
  resume: { fontSize: 12.5, paddingHorizontal: 14, paddingTop: 8 },
  title: { fontSize: 19, fontWeight: '800', lineHeight: 25 },
  by: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  actions: { gap: 8, paddingRight: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
  },
  desc: { borderRadius: 12, padding: 12, gap: 8 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  text: { fontSize: 15, lineHeight: 22 },
  next: {
    fontSize: 17,
    fontWeight: '800',
    paddingHorizontal: 14,
    marginBottom: 6,
  },
});
