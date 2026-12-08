import { t } from '../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { FeedItem } from '../lib/api';
import { timeAgo, viewsText } from '../lib/format';
import { useColors } from '../lib/theme';
import { useWatchLater } from '../lib/useWatchLater';
import { Avatar } from './Avatar';
import { Thumb } from './Thumb';

type Props = {
  post: FeedItem;
  /** card: во всю ширину; row: строка со значком справа; shelf: узкая карточка для горизонтальной полки. */
  layout?: 'card' | 'row' | 'shelf';
  /** Вместо «Смотреть позже» справа крестик (убрать из истории или списка). */
  onRemove?: () => void;
};

/** Карточка поста в стиле видеоплатформы. */
export function VideoCard({ post, layout = 'card', onRemove }: Props) {
  const c = useColors();
  const later = useWatchLater(post.id, post.stats.inWatchLater);
  const open = () => router.push(`/post/${post.id}`);
  const meta = `${viewsText(post.stats.views)} · ${timeAgo(post.publishedAt)}`;

  const side = onRemove ? (
    <Pressable
      onPress={onRemove}
      hitSlop={10}
      accessibilityLabel={t('Убрать из списка')}
      style={styles.iconBtn}
    >
      <Ionicons name="close" size={20} color={c.muted} />
    </Pressable>
  ) : (
    <Pressable
      onPress={() => void later.toggle()}
      hitSlop={10}
      accessibilityLabel={
        later.saved ? t('Убрать из «Смотреть позже»') : t('Смотреть позже')
      }
      style={styles.iconBtn}
    >
      <Ionicons
        name={later.saved ? 'time' : 'time-outline'}
        size={20}
        color={later.saved ? c.brand : c.muted}
      />
    </Pressable>
  );

  const lockChip = post.locked ? (
    <Text style={[styles.lockChip, { color: c.brand }]}>
      🔒{' '}
      {post.accessReason === 'higher_tier_required'
        ? t('Тариф «{0}»', post.minTier?.title)
        : t('Для подписчиков')}
    </Text>
  ) : null;

  if (layout === 'row' || layout === 'shelf') {
    const shelf = layout === 'shelf';
    return (
      <Pressable
        onPress={open}
        style={shelf ? styles.shelf : styles.row}
        accessibilityRole="button"
        accessibilityLabel={post.title}
      >
        <View style={shelf ? undefined : { width: 160 }}>
          <Thumb post={post} small radius={10} />
        </View>
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: c.text }]} numberOfLines={2}>
            {post.title}
          </Text>
          <Text style={[styles.meta, { color: c.muted }]} numberOfLines={1}>
            {post.creator.displayName}
          </Text>
          {!shelf && (
            <Text style={[styles.meta, { color: c.muted }]} numberOfLines={1}>
              {meta}
            </Text>
          )}
          {lockChip}
        </View>
        {!shelf && side}
      </Pressable>
    );
  }

  return (
    <View style={styles.card}>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={post.title}
      >
        <Thumb post={post} radius={0} />
      </Pressable>
      <View style={styles.info}>
        <Pressable onPress={() => router.push(`/c/${post.creator.handle}`)}>
          <Avatar
            name={post.creator.displayName}
            url={post.creator.avatarUrl}
            size={36}
          />
        </Pressable>
        <Pressable onPress={open} style={{ flex: 1, gap: 3 }}>
          <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
            {post.title}
          </Text>
          <Text style={[styles.meta, { color: c.muted }]} numberOfLines={1}>
            {post.creator.displayName} · {meta}
          </Text>
          {lockChip}
        </Pressable>
        {side}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, marginBottom: 18 },
  info: { flexDirection: 'row', gap: 12, paddingHorizontal: 12 },
  title: { fontSize: 15, fontWeight: '700', lineHeight: 20 },
  meta: { fontSize: 12.5 },
  iconBtn: { paddingTop: 2, paddingLeft: 4 },
  lockChip: { fontSize: 12, fontWeight: '700', marginTop: 2 },
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'flex-start',
  },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 14, fontWeight: '700', lineHeight: 18 },
  shelf: { width: 200, gap: 8 },
});
