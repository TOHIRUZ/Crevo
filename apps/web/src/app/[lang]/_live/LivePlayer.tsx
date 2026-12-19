'use client';

import { useEffect, useRef } from 'react';

/**
 * Плеер прямого эфира (HLS). Safari играет поток сам, остальным браузерам подключаем hls.js
 * в режиме низкой задержки. Ссылка подписана: при её обновлении поток перезагружается.
 */
export function LivePlayer({
  streamUrl,
  posterUrl,
  className,
}: {
  streamUrl: string;
  posterUrl: string | null;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = streamUrl;
      void video.play().catch(() => undefined);
      return;
    }
    let destroy = () => {};
    let cancelled = false;
    void import('hls.js').then(({ default: Hls }) => {
      if (cancelled || !Hls.isSupported()) return;
      const hls = new Hls({ lowLatencyMode: true, liveDurationInfinity: true });
      hls.loadSource(streamUrl);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        void video.play().catch(() => undefined);
      });
      destroy = () => hls.destroy();
    });
    return () => {
      cancelled = true;
      destroy();
    };
  }, [streamUrl]);

  return (
    <video
      ref={ref}
      className={className}
      poster={posterUrl ?? undefined}
      controls
      playsInline
      autoPlay
    />
  );
}
