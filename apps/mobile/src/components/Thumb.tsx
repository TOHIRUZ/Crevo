import { t } from '../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import type { PostView } from '@crevo/shared';
import {
  audienceText,
  coverColor,
  formatDuration,
  isNew,
  postKind,
  progressFraction,
} from '../lib/format';

/**
 * Обложка 16:9. Видео: кадр из Mux; фото: первая фотография; иначе цветная обложка с заголовком.
 * Обложка автора важнее всего. Закрытый пост: обложка (если есть) под замком, содержимое не грузится.
 */
export function Thumb({
  post,
  small,
  radius = 12,
}: {
  post: PostView;
  small?: boolean;
  radius?: number;
}) {
  const kind = postKind(post);
  const video = post.media.find(
    (m) => m.kind === 'video' && m.status === 'ready',
  );
  const image = post.media.find(
    (m) => m.kind === 'image' && m.status === 'ready',
  );
  // Обложку автор выкладывает для всех: она важнее кадра и видна даже у закрытого поста.
  const cover = post.cover?.status === 'ready' ? post.cover.url : null;
  const embedThumb = post.embeds.find((e) => e.thumbnailUrl)?.thumbnailUrl;
  const audioDuration = post.media.find((m) => m.kind === 'audio')?.durationSec;
  const picture =
    cover ??
    video?.posterUrl ??
    (kind === 'video' && !video ? embedThumb : null) ??
    (kind !== 'video' ? image?.url : null);
  const duration =
    post.videoDurationSec ??
    video?.durationSec ??
    post.stats.myProgress?.durationSec;
  const progress = progressFraction(post);

  return (
    <View
      style={[
        styles.thumb,
        { borderRadius: radius, backgroundColor: coverColor(post.id) },
      ]}
    >
      {post.locked ? (
        <View style={styles.center}>
          {cover && (
            <>
              <Image
                source={cover}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={150}
              />
              <View style={[StyleSheet.absoluteFill, styles.dim]} />
            </>
          )}
          <View style={[styles.lock, small && styles.lockSmall]}>
            <Ionicons name="lock-closed" color="#fff" size={small ? 16 : 22} />
          </View>
          {!small && <Text style={styles.lockText}>{audienceText(post)}</Text>}
        </View>
      ) : picture ? (
        <Image
          source={picture}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <View style={styles.textCover}>
          {kind === 'video' && (
            <View style={styles.center}>
              <View style={[styles.lock, small && styles.lockSmall]}>
                <Ionicons name="play" color="#fff" size={small ? 16 : 24} />
              </View>
            </View>
          )}
          <Text
            style={[styles.coverTitle, small && styles.coverTitleSmall]}
            numberOfLines={small ? 2 : 3}
          >
            {post.title}
          </Text>
        </View>
      )}
      {isNew(post) && (
        <Text style={[styles.newBadge, small && styles.newBadgeSmall]}>
          {t('НОВОЕ')}
        </Text>
      )}
      <View style={styles.badges}>
        {kind === 'video' && duration ? (
          <Text style={styles.badge}>{formatDuration(duration)}</Text>
        ) : kind === 'photo' ? (
          <Text style={styles.badge}>▣ {post.mediaCount.image}</Text>
        ) : kind === 'audio' ? (
          <Text style={styles.badge}>
            ♪ {audioDuration ? formatDuration(audioDuration) : t('Аудио')}
          </Text>
        ) : kind === 'text' ? (
          <Text style={styles.badge}>{t('Текст')}</Text>
        ) : null}
      </View>
      {progress > 0 && (
        <View style={styles.progress}>
          <View
            style={[
              styles.progressFill,
              { width: `${Math.max(progress * 100, 3)}%` },
            ]}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { width: '100%', aspectRatio: 16 / 9, overflow: 'hidden' },
  dim: { backgroundColor: 'rgba(13,8,26,0.35)' },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(13,8,26,0.35)',
  },
  lock: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  lockSmall: { width: 32, height: 32, borderRadius: 16 },
  lockText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  textCover: { flex: 1, justifyContent: 'flex-end', padding: 14 },
  coverTitle: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 19,
    lineHeight: 23,
  },
  coverTitleSmall: { fontSize: 12, lineHeight: 15 },
  badges: { position: 'absolute', right: 6, bottom: 6, flexDirection: 'row' },
  badge: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 5,
    overflow: 'hidden',
    backgroundColor: 'rgba(8,6,14,0.82)',
    fontVariant: ['tabular-nums'],
  },
  newBadge: {
    position: 'absolute',
    left: 6,
    top: 6,
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 5,
    overflow: 'hidden',
    backgroundColor: '#d6337a',
  },
  newBadgeSmall: { fontSize: 9, left: 4, top: 4, paddingHorizontal: 4 },
  progress: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  progressFill: { height: 3, backgroundColor: '#d6337a' },
});
