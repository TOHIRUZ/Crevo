import { t } from '../../lib/i18n';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Avatar } from '../../components/Avatar';
import { VideoCard } from '../../components/VideoCard';
import { ErrorBox, Loading, Message } from '../../components/ui';
import {
  api,
  errorText,
  type FeedItem,
  type MySubscription,
} from '../../lib/api';
import { isEntitled } from '../../lib/format';
import { useColors } from '../../lib/theme';
import { usePaged } from '../../lib/usePaged';

/** Подписки: новые публикации авторов, на которых подписан зритель. */
export default function FeedScreen() {
  const c = useColors();
  const feed = usePaged<FeedItem>('/me/feed');
  const [subs, setSubs] = useState<MySubscription[]>([]);

  useEffect(() => {
    api<MySubscription[]>('/me/subscriptions')
      .then((all) => setSubs(all.filter(isEntitled)))
      .catch(() => setSubs([]));
  }, [feed.refreshing]);

  if (feed.items === null && !feed.error) return <Loading />;

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.list}
      data={feed.items ?? []}
      keyExtractor={(p) => p.id}
      renderItem={({ item }) => <VideoCard post={item} />}
      refreshControl={
        <RefreshControl
          refreshing={feed.refreshing}
          onRefresh={feed.reload}
          tintColor={c.brand}
        />
      }
      onEndReached={feed.loadMore}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={
        <>
          {feed.error ? <ErrorBox text={errorText(feed.error)} /> : null}
          {subs.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.subs}
            >
              {subs.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => router.push(`/c/${s.creator.handle}`)}
                  style={styles.sub}
                >
                  <Avatar
                    name={s.creator.displayName}
                    url={s.creator.avatarUrl}
                    size={56}
                  />
                  <Text
                    style={{ color: c.text, fontSize: 12 }}
                    numberOfLines={1}
                  >
                    {s.creator.displayName}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </>
      }
      ListEmptyComponent={
        feed.error ? undefined : (
          <View style={{ paddingTop: 60 }}>
            <Message
              title={t('Пока ничего нового')}
              text={t(
                'Здесь появятся новые посты авторов, на которых вы подписаны.',
              )}
            />
          </View>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: 24,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  subs: { gap: 14, paddingVertical: 8, paddingHorizontal: 12, marginBottom: 8 },
  sub: { width: 68, alignItems: 'center', gap: 6 },
});
