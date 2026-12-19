import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { LiveView } from '@crevo/shared';
import { Avatar, Loading, Message } from '../components/ui';
import { api, errorText } from '../lib/api';
import { c, SAFE } from '../lib/theme';

export const LIVE_RED = '#e5243b';

/**
 * Прямой эфир на ТВ. Идёт и есть доступ: плеер на весь экран. Иначе карточка: «ещё не начался»
 * (экран обновится сам), «закончился» или «для подписчиков» (подписка оформляется на сайте).
 * Чата на ТВ нет: писать с пульта неудобно.
 */
export function LiveScreen({ id }: { id: string }) {
  const [live, setLive] = useState<LiveView | null>(null);
  const [error, setError] = useState<unknown>(null);
  const current = useRef<LiveView | null>(null);

  const load = useCallback(async () => {
    try {
      const next = await api<LiveView>(`/live/${encodeURIComponent(id)}`);
      const prev = current.current;
      // Ссылку на поток не меняем, пока она не скоро истечёт: иначе плеер перезапустится.
      if (
        prev?.playback &&
        next.playback &&
        new Date(prev.playback.expiresAt).getTime() - Date.now() > 10 * 60_000
      ) {
        next.playback = prev.playback;
      }
      current.current = next;
      setLive(next);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const watching = Boolean(live?.playback && !live.locked);
  useEffect(() => {
    if (!watching) return;
    const beat = () =>
      api(`/live/${encodeURIComponent(id)}/heartbeat`, {
        method: 'POST',
      }).catch(() => undefined);
    void beat();
    const timer = setInterval(() => void beat(), 20_000);
    return () => clearInterval(timer);
  }, [watching, id]);

  if (error && !live)
    return <Message title="Эфир недоступен" text={errorText(error)} />;
  if (!live) return <Loading />;
  if (live.playback && !live.locked && live.status === 'live')
    return <LivePlayer uri={live.playback.streamUrl} title={live.title} />;

  const title = live.locked
    ? live.accessReason === 'higher_tier_required'
      ? `Эфир для тарифа «${live.minTier?.title ?? ''}» и выше`
      : 'Закрытый эфир для подписчиков'
    : live.status === 'ended'
      ? 'Эфир закончился'
      : 'Эфир ещё не начался';
  const text = live.locked
    ? 'Оформите подписку на сайте crevo.uz, и эфир откроется здесь.'
    : live.status === 'ended'
      ? live.recordingPostId
        ? 'Запись эфира есть среди постов автора.'
        : 'Спасибо, что смотрели.'
      : live.scheduledAt
        ? `Начало ${new Date(live.scheduledAt).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Экран обновится сам.`
        : 'Экран обновится сам, когда автор выйдет в эфир.';

  return (
    <View style={styles.card}>
      <View style={styles.author}>
        <Avatar
          name={live.creator.displayName}
          url={live.creator.avatarUrl}
          size={64}
        />
        <Text style={styles.authorName}>{live.creator.displayName}</Text>
      </View>
      <Text style={styles.liveTitle}>{live.title}</Text>
      <Text style={styles.state}>
        {live.locked ? '🔒 ' : ''}
        {title}
      </Text>
      <Text style={styles.text}>{text}</Text>
    </View>
  );
}

function LivePlayer({ uri, title }: { uri: string; title: string }) {
  const player = useVideoPlayer({ uri, metadata: { title } }, (p) => {
    p.play();
  });
  useEffect(() => {
    // В браузере ТВ play() до загрузки не срабатывает: запускаем ещё раз, когда готово.
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') player.play();
    });
    return () => sub.remove();
  }, [player]);
  return (
    <View style={styles.wrap}>
      <VideoView
        player={player}
        nativeControls
        contentFit="contain"
        style={StyleSheet.absoluteFill}
        {...({ hasTVPreferredFocus: true } as object)}
      />
      <View style={styles.badge} pointerEvents="none">
        <Text style={styles.badgeText}>● В ЭФИРЕ</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000' },
  badge: {
    position: 'absolute',
    top: SAFE,
    left: SAFE,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: LIVE_RED,
  },
  badgeText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  card: { flex: 1, padding: SAFE * 2, justifyContent: 'center', gap: 18 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 18 },
  authorName: { color: c.text, fontSize: 24, fontWeight: '700' },
  liveTitle: { color: c.text, fontSize: 38, fontWeight: '800', maxWidth: 1100 },
  state: { color: c.text, fontSize: 26, fontWeight: '700' },
  text: { color: c.muted, fontSize: 22, maxWidth: 900 },
});
