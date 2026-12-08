import { t } from '../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { PostStats, PostView, ReactionValue } from '@crevo/shared';
import { api, errorText } from '../lib/api';
import { useColors } from '../lib/theme';

/** Счётчик после смены оценки: показываем сразу, не дожидаясь сервера. */
function optimistic(stats: PostStats, value: ReactionValue | null): PostStats {
  const next = { ...stats, myReaction: value };
  if (stats.myReaction === 'like') next.likes -= 1;
  if (stats.myReaction === 'dislike') next.dislikes -= 1;
  if (value === 'like') next.likes += 1;
  if (value === 'dislike') next.dislikes += 1;
  return next;
}

type Props = {
  post: PostView;
  /** Число комментариев меняет экран поста, поэтому счётчики можно задать снаружи. */
  stats?: PostStats;
  onStats?: (stats: PostStats) => void;
  /** Нажатие на «комментарии»: в ленте открывает пост. */
  onComments?: () => void;
  /** Экран просмотра: без рамки сверху и без счётчика комментариев (они ниже). */
  bare?: boolean;
};

/** Лайк, дизлайк и число комментариев. У закрытого поста только счётчики. */
export function Reactions({
  post,
  stats: outer,
  onStats,
  onComments,
  bare,
}: Props) {
  const c = useColors();
  const [inner, setInner] = useState(post.stats);
  const stats = outer ?? inner;
  const set = (s: PostStats) => (onStats ? onStats(s) : setInner(s));

  async function react(value: ReactionValue) {
    const next = stats.myReaction === value ? null : value;
    const before = stats;
    set(optimistic(stats, next));
    try {
      set(
        await api<PostStats>(`/posts/${post.id}/reaction`, {
          method: 'PUT',
          body: { value: next },
        }),
      );
    } catch (err) {
      set(before);
      Alert.alert(t('Не получилось'), errorText(err));
    }
  }

  const pill = (
    key: string,
    icon: React.ComponentProps<typeof Ionicons>['name'],
    count: number,
    active: string | null,
    onPress: (() => void) | undefined,
    label: string,
  ) => (
    <Pressable
      key={key}
      onPress={onPress}
      disabled={post.locked || !onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${count}`}
      accessibilityState={{ selected: Boolean(active), disabled: post.locked }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.pill,
        active
          ? { backgroundColor: active + '1a', borderColor: active + '44' }
          : bare
            ? { borderColor: c.line, backgroundColor: c.surfaceAlt }
            : { borderColor: 'transparent' },
        { opacity: post.locked ? 0.55 : pressed ? 0.6 : 1 },
      ]}
    >
      <Ionicons name={icon} size={18} color={active ?? c.muted} />
      <Text style={[styles.count, { color: active ?? c.muted }]}>{count}</Text>
    </Pressable>
  );

  return (
    <View
      style={
        bare
          ? { flexDirection: 'row', gap: 6 }
          : [styles.bar, { borderTopColor: c.line }]
      }
    >
      {pill(
        'like',
        stats.myReaction === 'like' ? 'thumbs-up' : 'thumbs-up-outline',
        stats.likes,
        stats.myReaction === 'like' ? c.brand : null,
        () => void react('like'),
        t('Нравится'),
      )}
      {pill(
        'dislike',
        stats.myReaction === 'dislike' ? 'thumbs-down' : 'thumbs-down-outline',
        stats.dislikes,
        stats.myReaction === 'dislike' ? c.danger : null,
        () => void react('dislike'),
        t('Не нравится'),
      )}
      {!bare &&
        pill(
          'comments',
          'chatbubble-outline',
          stats.comments,
          null,
          onComments,
          t('Комментарии'),
        )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  count: { fontSize: 14, fontWeight: '600' },
});
