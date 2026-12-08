import { t } from '../lib/i18n';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import type { PostView } from '@crevo/shared';
import { mediaSummary } from '../lib/format';
import { useColors } from '../lib/theme';

/**
 * Закрытый пост. В приложении нет оплаты и нет кнопки или ссылки на оплату:
 * App Store и Google Play отклоняют приложения, которые ведут к оплате цифровой подписки в обход их биллинга.
 * Подписку зритель оформляет на сайте, а здесь только видит, что пост для подписчиков.
 */
export function LockedBox({ post }: { post: PostView }) {
  const c = useColors();
  const media = mediaSummary(post.mediaCount);
  const title =
    post.accessReason === 'higher_tier_required' || post.visibility === 'tier'
      ? t('Доступно на тарифе «{0}» и выше', post.minTier?.title ?? '')
      : t('Доступно подписчикам автора');
  const cover = post.cover?.status === 'ready' ? post.cover.url : null;
  return (
    <View>
      {cover && (
        <Image
          source={cover}
          style={styles.cover}
          contentFit="cover"
          transition={150}
        />
      )}
      <View
        style={[
          styles.box,
          { backgroundColor: c.surfaceAlt, borderTopColor: c.line },
        ]}
      >
        <Text style={styles.lock}>🔒</Text>
        <Text style={[styles.title, { color: c.text }]}>{title}</Text>
        {media ? (
          <Text style={{ color: c.muted, fontSize: 14 }}>
            {t('Внутри: {0}', media)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 28,
    paddingHorizontal: 20,
    borderTopWidth: 1,
  },
  cover: { width: '100%', aspectRatio: 16 / 9 },
  lock: { fontSize: 28 },
  title: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
});
