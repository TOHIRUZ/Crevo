import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { MediaView } from '@crevo/shared';

export type TimeEvent = 'tick' | 'pause' | 'ended' | 'leave';

type Props = {
  media: MediaView;
  /** С какой секунды начать (продолжить просмотр). */
  startAt?: number;
  autoPlay?: boolean;
  /** Позиция для «Продолжить просмотр»: каждые 10 секунд, на паузе, в конце и при уходе с экрана. */
  onTime?: (
    positionSec: number,
    durationSec: number | null,
    event: TimeEvent,
  ) => void;
};

/**
 * Видео поста. С Mux играем HLS (streamUrl), без Mux (тестовый режим) файл целиком (url).
 * Ссылки подписаны сервером и живут несколько часов, поэтому их не сохраняем.
 */
export function VideoPlayer({ media, startAt = 0, autoPlay, onTime }: Props) {
  const uri = media.streamUrl ?? media.url ?? '';
  const onTimeRef = useRef(onTime);
  useEffect(() => {
    onTimeRef.current = onTime;
  });
  const player = useVideoPlayer(
    {
      uri,
      ...(media.posterUrl ? { metadata: { artwork: media.posterUrl } } : {}),
    },
    (p) => {
      p.loop = false;
      p.timeUpdateEventInterval = 10;
      if (autoPlay) p.play();
    },
  );

  useEffect(() => {
    const dur = () => (player.duration > 0 ? player.duration : null);
    const send = (event: TimeEvent) => {
      if (player.currentTime > 0 || event === 'ended')
        onTimeRef.current?.(
          event === 'ended'
            ? (dur() ?? player.currentTime)
            : player.currentTime,
          dur(),
          event,
        );
    };
    // Перемотка к месту остановки, когда видео загрузилось (раньше плеер её игнорирует).
    let seeked = startAt <= 0;
    const seek = () => {
      if (seeked) return;
      seeked = true;
      player.currentTime = startAt;
    };
    if (player.status === 'readyToPlay') seek();
    const subs = [
      player.addListener('statusChange', ({ status }) => {
        if (status === 'readyToPlay') seek();
      }),
      player.addListener('timeUpdate', () => send('tick')),
      player.addListener('playToEnd', () => send('ended')),
      player.addListener('playingChange', ({ isPlaying }) => {
        if (!isPlaying) send('pause');
      }),
    ];
    const app = AppState.addEventListener('change', (s) => {
      if (s !== 'active') send('leave');
    });
    return () => {
      // Экран закрывают: сохраняем, где остановился.
      try {
        send('leave');
      } catch {
        // плеер уже освобождён
      }
      subs.forEach((s) => s.remove());
      app.remove();
    };
    // startAt нужен только при первой загрузке.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player]);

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
