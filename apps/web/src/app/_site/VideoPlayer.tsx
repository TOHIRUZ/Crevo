'use client';

import { useEffect, useRef } from 'react';
import type { MediaView } from '@crevo/shared';

/**
 * Видео поста. С Mux приходит streamUrl (HLS): Safari играет его сам, остальным браузерам
 * подключаем hls.js. Без Mux (тестовый режим) играем файл целиком по url.
 */
export function VideoPlayer({ media, className }: { media: MediaView; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const stream = media.streamUrl;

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
      const hls = new Hls();
      hls.loadSource(stream);
      hls.attachMedia(video);
      destroy = () => hls.destroy();
    });
    return () => {
      cancelled = true;
      destroy();
    };
  }, [stream]);

  return (
    <video
      ref={ref}
      className={className}
      src={stream ? undefined : (media.url ?? undefined)}
      poster={media.posterUrl ?? undefined}
      controls
      playsInline
      preload="metadata"
    />
  );
}
