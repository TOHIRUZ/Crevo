import { useVideoPlayer, VideoView } from 'expo-video';
import type { MediaView } from '@crevo/shared';
import { StyleSheet, View } from 'react-native';

/**
 * Видео на весь экран. С Mux играем HLS (streamUrl) по подписанному токену, без Mux (тестовый режим) файл (url).
 * Пауза, перемотка и выход: кнопками пульта через встроенные элементы управления плеера.
 */
export function PlayerScreen({
  media,
  title,
}: {
  media: MediaView;
  title: string;
}) {
  const player = useVideoPlayer(
    {
      uri: media.streamUrl ?? media.url ?? '',
      metadata: {
        title,
        ...(media.posterUrl ? { artwork: media.posterUrl } : {}),
      },
    },
    (p) => {
      p.loop = false;
      p.play();
    },
  );
  return (
    <View style={styles.wrap}>
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        style={StyleSheet.absoluteFill}
        // Пульт сразу управляет плеером.
        {...({ hasTVPreferredFocus: true } as object)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000' },
});
