import { t } from '../lib/i18n';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MediaView } from '@crevo/shared';
import { useColors } from '../lib/theme';
import { VideoPlayer } from './VideoPlayer';

const ratioOf = (m: MediaView, fallback: number) =>
  m.width && m.height ? m.width / m.height : fallback;

/** Все фото и видео открытого поста. Фото открывается на весь экран по нажатию. */
export function PostMedia({ media }: { media: MediaView[] }) {
  const c = useColors();
  return (
    <View style={{ gap: 2 }}>
      {media.map((m) =>
        m.status !== 'ready' ? (
          <View
            key={m.id}
            style={[styles.note, { backgroundColor: c.surfaceAlt }]}
          >
            <Text style={{ color: c.muted }}>
              {m.status === 'errored'
                ? t('Файл не удалось обработать')
                : t('Видео обрабатывается, загляните чуть позже')}
            </Text>
          </View>
        ) : m.kind === 'video' ? (
          <VideoPlayer key={m.id} media={m} />
        ) : (
          <Pressable
            key={m.id}
            accessibilityLabel={t('Открыть фото')}
            onPress={() =>
              m.url &&
              router.push({ pathname: '/photo', params: { url: m.url } })
            }
          >
            <Image
              source={m.url}
              style={{
                width: '100%',
                aspectRatio: Math.min(Math.max(ratioOf(m, 4 / 3), 3 / 4), 2),
              }}
              contentFit="cover"
              transition={150}
            />
          </Pressable>
        ),
      )}
    </View>
  );
}

/** Обложка поста в ленте: первое фото или кадр видео со значком воспроизведения. */
export function MediaCover({
  media,
  count,
}: {
  media: MediaView[];
  count: number;
}) {
  const first = media.find((m) => m.status === 'ready');
  if (!first) return null;
  const image = first.kind === 'image' ? first.url : first.posterUrl;
  return (
    <View>
      {image ? (
        <Image
          source={image}
          style={{
            width: '100%',
            aspectRatio: Math.min(Math.max(ratioOf(first, 16 / 9), 4 / 5), 2),
          }}
          contentFit="cover"
          transition={150}
        />
      ) : (
        <View style={[styles.videoStub, { backgroundColor: '#14121a' }]} />
      )}
      {first.kind === 'video' && (
        <View style={styles.playWrap} pointerEvents="none">
          <View style={styles.play}>
            <Text style={styles.playIcon}>▶</Text>
          </View>
        </View>
      )}
      {count > 1 && (
        <View style={[styles.more, { backgroundColor: 'rgba(0,0,0,0.6)' }]}>
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>
            +{count - 1}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { padding: 20, alignItems: 'center' },
  videoStub: { width: '100%', aspectRatio: 16 / 9 },
  playWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIcon: { color: '#fff', fontSize: 24, marginLeft: 4 },
  more: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
});
