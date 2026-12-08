'use client';

import { useEffect, useRef, type RefObject } from 'react';
import type { MediaView } from '@crevo/shared';

/** Почему плеер сообщает позицию: идёт просмотр, пауза, конец или зритель уходит со страницы. */
export type TimeEvent = 'tick' | 'pause' | 'ended' | 'leave';

type Props = {
  media: MediaView;
  className?: string;
  /** С какой секунды начать (продолжить просмотр). */
  startAt?: number;
  autoPlay?: boolean;
  onTime?: (
    positionSec: number,
    durationSec: number | null,
    event: TimeEvent,
  ) => void;
  videoRef?: RefObject<HTMLVideoElement | null>;
};

/**
 * Видео поста. С Mux приходит streamUrl (HLS): Safari играет его сам, остальным браузерам
 * подключаем hls.js. Без Mux (тестовый режим) играем файл целиком по url.
 */
export function VideoPlayer({
  media,
  className,
  startAt,
  autoPlay,
  onTime,
  videoRef,
}: Props) {
  const own = useRef<HTMLVideoElement>(null);
  const ref = videoRef ?? own;
  const stream = media.streamUrl;
  const onTimeRef = useRef(onTime);
  useEffect(() => {
    onTimeRef.current = onTime;
  });

  useEffect(() => {
    const video = ref.current;
    if (!video || !stream) return;
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = stream;
      return;
    }
    let destroy = () => {};
    let cancelled = false;
    void import('hls.js').then(({ default: Hls }) => {
      if (cancelled || !Hls.isSupported()) return;
      const hls = new Hls({ startPosition: startAt ?? -1 });
      hls.loadSource(stream);
      hls.attachMedia(video);
      destroy = () => hls.destroy();
    });
    return () => {
      cancelled = true;
      destroy();
    };
    // startAt нужен только при первой загрузке потока.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, ref]);

  // Позиция для «Продолжить просмотр»: раз в несколько секунд, на паузе, в конце и при уходе.
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const dur = () =>
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : null;
    const send = (event: TimeEvent) => {
      if (video.currentTime > 0 || event === 'ended')
        onTimeRef.current?.(
          event === 'ended' ? (dur() ?? video.currentTime) : video.currentTime,
          dur(),
          event,
        );
    };
    const tick = () => send('tick');
    const pause = () => !video.ended && send('pause');
    const ended = () => send('ended');
    const leave = () => send('leave');
    const hidden = () => document.visibilityState === 'hidden' && leave();
    const seekStart = () => {
      if (startAt && startAt > 0 && video.currentTime < 1)
        video.currentTime = startAt;
    };
    video.addEventListener('timeupdate', tick);
    video.addEventListener('pause', pause);
    video.addEventListener('ended', ended);
    video.addEventListener('loadedmetadata', seekStart);
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      leave();
      video.removeEventListener('timeupdate', tick);
      video.removeEventListener('pause', pause);
      video.removeEventListener('ended', ended);
      video.removeEventListener('loadedmetadata', seekStart);
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [ref, startAt]);

  return (
    <video
      ref={ref}
      className={className}
      src={stream ? undefined : (media.url ?? undefined)}
      poster={media.posterUrl ?? undefined}
      controls
      playsInline
      autoPlay={autoPlay}
      preload="metadata"
    />
  );
}
