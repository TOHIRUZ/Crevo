import { t, intlLocale } from '../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type DownloadEntry, formatSize, isExpired } from '../lib/downloads';
import { formatDuration } from '../lib/format';
import { useColors } from '../lib/theme';

const until = (iso: string) =>
  new Date(iso).toLocaleDateString(intlLocale(), {
    day: 'numeric',
    month: 'long',
  });

/** Строка скачанного видео: обложка, название, автор, размер и до какого числа можно смотреть. */
export function DownloadRow({
  entry,
  onOpen,
  onDelete,
}: {
  entry: DownloadEntry;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const c = useColors();
  const expired = isExpired(entry);
  const duration = entry.files[0]?.durationSec;
  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
      accessibilityRole="button"
    >
      <View style={[styles.thumb, { backgroundColor: c.surfaceAlt }]}>
        {entry.posterUri ? (
          <Image
            source={entry.posterUri}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
          />
        ) : (
          <Ionicons name="play" size={26} color={c.muted} />
        )}
        {duration ? (
          <Text style={styles.duration}>{formatDuration(duration)}</Text>
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{ color: c.text, fontWeight: '700', fontSize: 15 }}
          numberOfLines={2}
        >
          {entry.title}
        </Text>
        <Text style={{ color: c.muted, fontSize: 13 }} numberOfLines={1}>
          {entry.creator.displayName} · {formatSize(entry.sizeBytes)}
        </Text>
        <Text style={{ color: expired ? c.danger : c.muted, fontSize: 12 }}>
          {expired
            ? t('Срок истёк: подключитесь к интернету')
            : t('Без интернета до {0}', until(entry.offlineUntil))}
        </Text>
      </View>
      <Pressable
        onPress={onDelete}
        hitSlop={10}
        accessibilityLabel={t('Удалить скачанное')}
      >
        <Ionicons name="trash-outline" size={20} color={c.muted} />
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  thumb: {
    width: 128,
    aspectRatio: 16 / 9,
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  duration: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    color: '#fff',
    backgroundColor: 'rgba(0,0,0,0.75)',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 4,
    borderRadius: 4,
    overflow: 'hidden',
  },
});
