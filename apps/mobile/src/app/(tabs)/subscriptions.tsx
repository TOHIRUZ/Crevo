import { t } from '../../lib/i18n';
import { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Avatar } from '../../components/Avatar';
import { ErrorBox, Loading, Message } from '../../components/ui';
import { api, errorText, type MySubscription } from '../../lib/api';
import { isEntitled, subscriptionStatusText } from '../../lib/format';
import { useColors } from '../../lib/theme';

/**
 * Мои подписки: только просмотр. Оформление, отмена и карты живут на сайте: в приложении нет оплаты
 * и нет призывов оплатить в обход App Store и Google Play (правило 3.1.3(a) для «reader»-приложений).
 */
export default function SubscriptionsScreen() {
  const c = useColors();
  const [subs, setSubs] = useState<MySubscription[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const all = await api<MySubscription[]>('/me/subscriptions');
      // Сначала действующие, потом закончившиеся.
      setSubs([
        ...all.filter(isEntitled),
        ...all.filter((s) => !isEntitled(s)),
      ]);
      setError(null);
    } catch (err) {
      setError(err);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (subs === null && !error) return <Loading />;

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.list}
      data={subs ?? []}
      keyExtractor={(s) => s.id}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={load}
          tintColor={c.brand}
        />
      }
      ListHeaderComponent={
        error ? <ErrorBox text={errorText(error)} /> : undefined
      }
      renderItem={({ item }) => {
        const active = isEntitled(item);
        return (
          <Pressable
            onPress={() => router.push(`/c/${item.creator.handle}`)}
            style={StyleSheet.flatten([
              styles.row,
              {
                borderColor: c.line,
                backgroundColor: c.surface,
                opacity: active ? 1 : 0.6,
              },
            ])}
          >
            <Avatar
              name={item.creator.displayName}
              url={item.creator.avatarUrl}
              size={48}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <Text
                style={{ color: c.text, fontSize: 16, fontWeight: '600' }}
                numberOfLines={1}
              >
                {item.creator.displayName}
              </Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>
                {t('Тариф «{0}»', item.tier.title)}
              </Text>
              <Text
                style={{
                  color: item.status === 'past_due' ? c.danger : c.muted,
                  fontSize: 13,
                }}
              >
                {subscriptionStatusText(item)}
              </Text>
            </View>
          </Pressable>
        );
      }}
      ListEmptyComponent={
        error ? undefined : (
          <View style={{ paddingTop: 60 }}>
            <Message
              title={t('Подписок пока нет')}
              text={t('Здесь будут авторы, на которых вы подписаны.')}
            />
          </View>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  list: {
    padding: 12,
    gap: 10,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
    borderRadius: 14,
  },
});
