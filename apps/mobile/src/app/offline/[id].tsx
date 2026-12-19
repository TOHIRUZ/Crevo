import { t } from '../../lib/i18n';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { MediaView } from '@crevo/shared';
import { Message } from '../../components/ui';
import { VideoPlayer } from '../../components/VideoPlayer';
import { isExpired, useDownloads } from '../../lib/downloads';
import { useColors } from '../../lib/theme';

/** Просмотр скачанного видео с телефона, без интернета. Место остановки сохраняется локально. */
export default function OfflineWatch() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { entries, savePosition } = useDownloads();
  const entry = entries.find((e) => e.postId === id);

  if (!entry)
    return (
      <Message
        title={t('Видео не найдено')}
        text={t('Его удалили с телефона.')}
      />
    );
  if (isExpired(entry))
    return (
      <Message
        title={t('Срок просмотра без интернета истёк')}
        text={t(
          'Подключитесь к интернету: приложение проверит подписку и продлит срок.',
        )}
      />
    );

  return (
    <ScrollView style={{ backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: entry.title }} />
      {entry.files.map((f, i) => {
        const media: MediaView = {
          id: f.mediaId,
          kind: 'video',
          status: 'ready',
          contentType: 'video/mp4',
          fileName: '',
          sizeBytes: 0,
          width: f.width,
          height: f.height,
          durationSec: f.durationSec,
          url: f.uri,
          streamUrl: null,
          posterUrl: null,
          expiresAt: null,
        };
        return (
          <VideoPlayer
            key={f.mediaId}
            media={media}
            autoPlay={i === 0}
            startAt={i === 0 ? entry.positionSec : 0}
            onTime={
              i === 0
                ? (pos, dur, event) => {
                    const done = event === 'ended' || (dur && pos > dur - 5);
                    savePosition(entry.postId, done ? 0 : pos);
                  }
                : undefined
            }
          />
        );
      })}
      <View style={styles.info}>
        <Text style={[styles.title, { color: c.text }]}>{entry.title}</Text>
        <Text style={{ color: c.muted, fontSize: 14 }}>
          {t('{0} · скачано на телефон', entry.creator.displayName)}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  info: { padding: 14, gap: 6 },
  title: { fontSize: 19, fontWeight: '800', lineHeight: 25 },
});
