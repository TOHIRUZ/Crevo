import { useVideoPlayer, VideoView } from 'expo-video';
import type { MediaView } from '@crevo/shared';

/**
 * Видео поста. С Mux играем HLS (streamUrl), без Mux (тестовый режим) файл целиком (url).
 * Ссылки подписаны сервером и живут несколько часов, поэтому их не сохраняем.
 */
export function VideoPlayer({ media }: { media: MediaView }) {
  const uri = media.streamUrl ?? media.url ?? '';
  const player = useVideoPlayer(
    {
      uri,
      ...(media.posterUrl ? { metadata: { artwork: media.posterUrl } } : {}),
    },
    (p) => {
      p.loop = false;
    },
  );
  const ratio =
    media.width && media.height ? media.width / media.height : 16 / 9;
  return (
    <VideoView
      player={player}
      nativeControls
      fullscreenOptions={{ enable: true }}
      allowsPictureInPicture
      contentFit="contain"
      style={{
        width: '100%',
        aspectRatio: Math.max(ratio, 9 / 16),
        backgroundColor: '#000',
      }}
    />
  );
}
