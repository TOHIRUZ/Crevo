import { useEffect, useRef } from 'react';
import { useVideoPlayer, VideoView } from 'expo-video';
import type { MediaView } from '@crevo/shared';
import { StyleSheet, View } from 'react-native';
import { api } from '../lib/api';

/**
 * Видео на весь экран. С Mux играем HLS (streamUrl) по подписанному токену, без Mux (тестовый режим) файл (url).
 * Пауза, перемотка и выход: кнопками пульта через встроенные элементы управления плеера.
 *
 * Продолжить просмотр: начинаем с startAt и сохраняем позицию на сервере (каждые 10 секунд, на паузе,
 * в конце и при выходе). Позиция общая с сайтом и телефоном: остановился на ТВ, продолжил в телефоне.
 */
export function PlayerScreen({
  media,
  title,
  startAt = 0,
  progressPostId,
  progressLessonId,
}: {
  media: MediaView;
  title: string;
  startAt?: number;
  progressPostId?: string;
  progressLessonId?: string;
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
      // Раз в секунду знаем позицию: при выходе плеер может быть уже освобождён.
      p.timeUpdateEventInterval = 1;
      p.play();
    },
  );
  const lastSent = useRef(0);
  const lastPos = useRef(0);

  useEffect(() => {
    const duration = () => (player.duration > 0 ? player.duration : null);
    const save = (positionSec: number, force: boolean) => {
      const path = progressLessonId
        ? `/lessons/${encodeURIComponent(progressLessonId)}/progress`
        : progressPostId
          ? `/posts/${encodeURIComponent(progressPostId)}/progress`
          : null;
      if (!path) return;
      const now = Date.now();
      if (!force && now - lastSent.current < 9_000) return;
      lastSent.current = now;
      void api(path, {
        method: 'PUT',
        body: {
          positionSec: Math.max(0, positionSec),
          durationSec: duration(),
        },
      }).catch(() => undefined);
    };
    const current = () => {
      try {
        lastPos.current = player.currentTime;
      } catch {
        // плеер уже освобождён: берём последнюю известную позицию
      }
      return lastPos.current;
    };

    // Плеер игнорирует перемотку до загрузки: ждём готовности.
    let seeked = startAt <= 0;
    const seek = () => {
      if (seeked) return;
      seeked = true;
      player.currentTime = startAt;
    };
    let started = false;
    if (player.status === 'readyToPlay') {
      seek();
      started = true;
    }
    const subs = [
      player.addListener('statusChange', ({ status }) => {
        if (status !== 'readyToPlay') return;
        seek();
        // В браузере ТВ play() до загрузки видео не срабатывает: запускаем ещё раз, когда готово.
        if (!started) {
          started = true;
          player.play();
        }
      }),
      player.addListener('timeUpdate', ({ currentTime }) => {
        if (!seeked || currentTime <= 0) return;
        lastPos.current = currentTime;
        save(currentTime, false);
      }),
      player.addListener('playingChange', ({ isPlaying }) => {
        if (!isPlaying && seeked && current() > 0) save(current(), true);
      }),
      player.addListener('playToEnd', () =>
        save(duration() ?? current(), true),
      ),
    ];
    return () => {
      // «Назад» с пульта: запоминаем, где остановились (если видео успело начаться с нужного места).
      if (seeked && current() > 0) save(current(), true);
      subs.forEach((s) => s.remove());
    };
    // startAt нужен только при открытии.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, progressPostId, progressLessonId]);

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
