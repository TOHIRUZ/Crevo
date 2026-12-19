import { t } from '../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEvent } from 'expo';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useVideoPlayer } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import {
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { EmbedView, ImageLayout, MediaView } from '@crevo/shared';
import { formatDuration } from '../lib/format';
import { useColors } from '../lib/theme';
import { VideoPlayer } from './VideoPlayer';

const ratioOf = (m: MediaView, fallback: number) =>
  m.width && m.height ? m.width / m.height : fallback;

/**
 * Всё содержимое открытого поста: фото (списком или слайд-шоу), видео, аудио, файлы,
 * видео с YouTube/Vimeo/Rutube (открываются в приложении площадки) и ссылки.
 */
export function PostMedia({
  media,
  embeds = [],
  imageLayout = 'gallery',
  slideSec = 5,
}: {
  media: MediaView[];
  embeds?: EmbedView[];
  imageLayout?: ImageLayout;
  slideSec?: number;
}) {
  const c = useColors();
  const photos = media.filter(
    (m) => m.kind === 'image' && m.status === 'ready',
  );
  const slideshow = imageLayout === 'slideshow' && photos.length > 1;
  const music = media.find((m) => m.kind === 'audio' && m.status === 'ready');
  const files = media.filter((m) => m.kind === 'file' && m.status === 'ready');
  const videoEmbeds = embeds.filter((e) => e.playerUrl);
  const links = embeds.filter((e) => !e.playerUrl);
  return (
    <View style={{ gap: 2 }}>
      {slideshow && <Slideshow photos={photos} sec={slideSec} music={music} />}
      {videoEmbeds.map((e) => (
        <EmbedCard key={e.id} embed={e} />
      ))}
      {media.map((m) =>
        m.kind === 'file' ||
        (slideshow && m.kind === 'image') ? null : m.status !== 'ready' ? (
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
        ) : m.kind === 'audio' ? (
          <AudioRow key={m.id} media={m} />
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
      {(files.length > 0 || links.length > 0) && (
        <View style={styles.rows}>
          {files.map((m) => (
            <Row
              key={m.id}
              icon="document-outline"
              badge={fileExt(m.fileName)}
              title={m.fileName || t('Файл')}
              subtitle={[fileExt(m.fileName), formatBytes(m.sizeBytes)]
                .filter(Boolean)
                .join(' · ')}
              action={t('Скачать')}
              onPress={() => m.url && void Linking.openURL(m.url)}
            />
          ))}
          {links.map((e) => (
            <Row
              key={e.id}
              icon="link-outline"
              title={e.title || hostOf(e.url)}
              subtitle={e.title ? hostOf(e.url) : e.url}
              action="↗"
              onPress={() => void Linking.openURL(e.url)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const PROVIDER: Record<string, string> = {
  youtube: 'YouTube',
  vimeo: 'Vimeo',
  rutube: 'Rutube',
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

export function fileExt(name: string) {
  return /\.([a-z0-9]{1,6})$/i.exec(name)?.[1]?.toUpperCase() ?? '';
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  const units = ['КБ', 'МБ', 'ГБ'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${(v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toString().replace('.', ',')} ${units[i]}`;
}

/** Видео с YouTube/Vimeo/Rutube: превью, по нажатию открывается приложение площадки. */
export function EmbedCard({ embed }: { embed: EmbedView }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Смотреть на {0}', PROVIDER[embed.provider] ?? '')}
      onPress={() => void Linking.openURL(embed.url)}
      style={styles.embed}
    >
      {embed.thumbnailUrl ? (
        <Image
          source={embed.thumbnailUrl}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, styles.embedDim]} />
      <View
        style={[
          styles.embedPlay,
          embed.provider === 'youtube' && { backgroundColor: '#ff0033' },
        ]}
      >
        <Ionicons name="play" size={26} color="#fff" />
      </View>
      <View style={styles.embedLabel}>
        {embed.title ? (
          <Text style={styles.embedTitle} numberOfLines={2}>
            {embed.title}
          </Text>
        ) : null}
        <Text style={styles.embedProvider}>
          {t('Смотреть на {0}', PROVIDER[embed.provider] ?? '')} ↗
        </Text>
      </View>
    </Pressable>
  );
}

function Row(props: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  badge?: string;
  title: string;
  subtitle: string;
  action: string;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.row,
        {
          borderColor: c.line,
          backgroundColor: c.surface,
          opacity: pressed ? 0.7 : 1,
        },
      ]}
    >
      <View style={[styles.rowIcon, { backgroundColor: c.surfaceAlt }]}>
        <Ionicons name={props.icon} size={22} color={c.brand} />
        {props.badge ? (
          <Text style={[styles.rowBadge, { backgroundColor: c.brand }]}>
            {props.badge}
          </Text>
        ) : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: c.text, fontWeight: '700' }} numberOfLines={1}>
          {props.title}
        </Text>
        <Text style={{ color: c.muted, fontSize: 12.5 }} numberOfLines={1}>
          {props.subtitle}
        </Text>
      </View>
      <Text style={{ color: c.brand, fontWeight: '700' }}>{props.action}</Text>
    </Pressable>
  );
}

/** Аудио: играет плеер expo-video (он умеет и звук без картинки). */
function AudioRow({ media }: { media: MediaView }) {
  const c = useColors();
  const barWidth = useRef(0);
  const player = useVideoPlayer(media.url ?? '', (p) => {
    p.loop = false;
    p.timeUpdateEventInterval = 0.5;
    p.staysActiveInBackground = true;
    p.showNowPlayingNotification = true;
  });
  const { isPlaying } = useEvent(player, 'playingChange', {
    isPlaying: player.playing,
  });
  const time = useEvent(player, 'timeUpdate', {
    currentTime: 0,
    currentLiveTimestamp: null,
    currentOffsetFromLive: null,
    bufferedPosition: 0,
  });
  const dur = player.duration > 0 ? player.duration : (media.durationSec ?? 0);
  const pos = time?.currentTime ?? 0;
  const name = media.fileName.replace(/\.[a-z0-9]{1,5}$/i, '') || t('Аудио');
  return (
    <View
      style={[styles.row, { borderColor: c.line, backgroundColor: c.surface }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? t('Пауза') : t('Слушать')}
        onPress={() => (isPlaying ? player.pause() : player.play())}
        style={[styles.audioBtn, { backgroundColor: c.brand }]}
      >
        <Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color="#fff" />
      </Pressable>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Text style={{ color: c.text, fontWeight: '700' }} numberOfLines={1}>
          {name}
        </Text>
        <Pressable
          onPress={(e) => {
            const w = barWidth.current;
            if (dur && w)
              player.currentTime = (e.nativeEvent.locationX / w) * dur;
          }}
          onLayout={(e) => (barWidth.current = e.nativeEvent.layout.width)}
          hitSlop={8}
        >
          <View style={[styles.audioBar, { backgroundColor: c.lineStrong }]}>
            <View
              style={{
                width: `${dur ? Math.min(100, (pos / dur) * 100) : 0}%`,
                height: '100%',
                backgroundColor: c.brand,
              }}
            />
          </View>
        </Pressable>
        <Text style={{ color: c.muted, fontSize: 12 }}>
          {formatDuration(pos)} / {dur ? formatDuration(dur) : '—'}
        </Text>
      </View>
      <Pressable
        accessibilityLabel={t('Назад на 15 секунд')}
        onPress={() => player.seekBy(-15)}
        hitSlop={6}
      >
        <Ionicons name="play-back-outline" size={20} color={c.muted} />
      </Pressable>
      <Pressable
        accessibilityLabel={t('Вперёд на 15 секунд')}
        onPress={() => player.seekBy(15)}
        hitSlop={6}
      >
        <Ionicons name="play-forward-outline" size={20} color={c.muted} />
      </Pressable>
    </View>
  );
}

/** Слайд-шоу: кадры сменяются сами, нажатие ставит на паузу, свайп листает. */
function Slideshow({
  photos,
  sec,
  music,
}: {
  photos: MediaView[];
  sec: number;
  music?: MediaView;
}) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [width, setWidth] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const player = useVideoPlayer(music?.url ?? null, (p) => {
    p.loop = true;
  });

  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => {
      const next = (i + 1) % photos.length;
      setI(next);
      list.current?.scrollTo({ x: next * width, animated: true });
    }, sec * 1000);
    return () => clearTimeout(id);
  }, [playing, i, sec, photos.length, width]);

  useEffect(() => {
    if (!music) return;
    if (playing && soundOn) player.play();
    else player.pause();
  }, [playing, soundOn, music, player]);

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView
        ref={list}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) =>
          width && setI(Math.round(e.nativeEvent.contentOffset.x / width))
        }
      >
        {photos.map((m) => (
          <Pressable
            key={m.id}
            onPress={() => setPlaying((p) => !p)}
            style={{ width, aspectRatio: 4 / 5, backgroundColor: '#000' }}
          >
            <Image
              source={m.url}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              transition={300}
            />
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.bars} pointerEvents="none">
        {photos.map((m, n) => (
          <View
            key={m.id}
            style={[styles.barItem, n <= i && { backgroundColor: '#fff' }]}
          />
        ))}
      </View>
      <View style={styles.slideTools}>
        <Pressable
          accessibilityLabel={playing ? t('Пауза') : t('Смотреть')}
          onPress={() => setPlaying((p) => !p)}
          style={styles.slideBtn}
        >
          <Ionicons name={playing ? 'pause' : 'play'} size={18} color="#fff" />
        </Pressable>
        <Text style={styles.slideCount}>
          {i + 1} / {photos.length}
        </Text>
        {music && (
          <Pressable
            accessibilityLabel={
              soundOn ? t('Выключить музыку') : t('Включить музыку')
            }
            onPress={() => setSoundOn((v) => !v)}
            style={styles.slideBtn}
          >
            <Ionicons
              name={soundOn ? 'volume-high' : 'volume-mute'}
              size={18}
              color="#fff"
            />
          </Pressable>
        )}
      </View>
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
  const first = media.find(
    (m) => m.status === 'ready' && (m.kind === 'image' || m.kind === 'video'),
  );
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
  rows: { paddingVertical: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginHorizontal: 12,
    marginVertical: 4,
    borderWidth: 1,
    borderRadius: 14,
  },
  rowIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBadge: {
    position: 'absolute',
    bottom: -4,
    paddingHorizontal: 4,
    borderRadius: 4,
    overflow: 'hidden',
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
  },
  audioBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioBar: { height: 5, borderRadius: 3, overflow: 'hidden' },
  embed: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#14121a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  embedDim: { backgroundColor: 'rgba(0,0,0,0.25)' },
  embedPlay: {
    width: 68,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(20,18,26,0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  embedLabel: { position: 'absolute', left: 12, right: 12, bottom: 10 },
  embedTitle: { color: '#fff', fontWeight: '700', fontSize: 15 },
  embedProvider: { color: '#fff', fontSize: 12.5, opacity: 0.9 },
  bars: {
    position: 'absolute',
    top: 8,
    left: 10,
    right: 10,
    flexDirection: 'row',
    gap: 4,
  },
  barItem: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  slideTools: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 3,
    borderRadius: 99,
    backgroundColor: 'rgba(12,8,22,0.7)',
  },
  slideBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slideCount: { color: '#fff', fontWeight: '700', paddingHorizontal: 4 },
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
