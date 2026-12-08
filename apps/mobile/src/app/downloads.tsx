import { t } from '../lib/i18n';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Alert, FlatList, Text, View } from 'react-native';
import { DownloadRow } from '../components/DownloadRow';
import { Message } from '../components/ui';
import { formatSize, useDownloads } from '../lib/downloads';
import { useColors } from '../lib/theme';

/** Скачанные видео: работают без интернета. */
export default function DownloadsScreen() {
  const c = useColors();
  const { entries, remove, sync, supported } = useDownloads();
  useFocusEffect(
    useCallback(() => {
      void sync();
    }, [sync]),
  );

  if (!supported)
    return (
      <Message
        title={t('Скачивание недоступно')}
        text={t('Скачивать видео можно в приложении на телефоне.')}
      />
    );

  const total = entries.reduce((n, e) => n + e.sizeBytes, 0);
  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ paddingVertical: 8 }}
      data={entries}
      keyExtractor={(e) => e.postId}
      ListHeaderComponent={
        entries.length ? (
          <Text
            style={{
              color: c.muted,
              fontSize: 13,
              paddingHorizontal: 16,
              paddingBottom: 6,
            }}
          >
            {t('{0} · {1} на телефоне', entries.length, formatSize(total))}
          </Text>
        ) : undefined
      }
      renderItem={({ item }) => (
        <DownloadRow
          entry={item}
          onOpen={() => router.push(`/offline/${item.postId}`)}
          onDelete={() =>
            Alert.alert(t('Удалить скачанное видео?'), item.title, [
              { text: t('Отмена'), style: 'cancel' },
              {
                text: t('Удалить'),
                style: 'destructive',
                onPress: () => void remove(item.postId),
              },
            ])
          }
        />
      )}
      ListEmptyComponent={
        <View style={{ paddingTop: 40 }}>
          <Message
            title={t('Нет скачанных видео')}
            text={t(
              'Нажмите «Скачать» под видео, чтобы смотреть его без интернета.',
            )}
          />
        </View>
      }
    />
  );
}
