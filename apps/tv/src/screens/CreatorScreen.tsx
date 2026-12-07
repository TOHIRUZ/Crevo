import { Image } from 'expo-image';
import type { PostView } from '@crevo/shared';
import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { PostTile } from '../components/PostTile';
import { Avatar, Loading, Message } from '../components/ui';
import { api, ApiRequestError, errorText, type CreatorPage } from '../lib/api';
import { isEntitled, subscriptionStatusText } from '../lib/format';
import { useNav } from '../lib/nav';
import { c, SAFE } from '../lib/theme';
import { usePaged } from '../lib/usePaged';

/** Страница автора: шапка и посты сеткой. Закрытые посты видны с замком. */
export function CreatorScreen({ handle }: { handle: string }) {
  const { push } = useNav();
  const [creator, setCreator] = useState<CreatorPage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const posts = usePaged<PostView>(
    `/creators/${encodeURIComponent(handle)}/posts`,
  );

  useEffect(() => {
    api<CreatorPage>(`/creators/${encodeURIComponent(handle)}`)
      .then(setCreator)
      .catch(setError);
  }, [handle]);

  if (error instanceof ApiRequestError && error.status === 404)
    return (
      <Message
        title="Автор не найден"
        text={`Страницы @${handle} нет или она удалена.`}
      />
    );
  if (error)
    return (
      <Message title="Не удалось открыть страницу" text={errorText(error)} />
    );
  if (!creator) return <Loading />;

  const sub = creator.viewer?.subscription;
  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      data={posts.items ?? []}
      keyExtractor={(p) => p.id}
      numColumns={3}
      columnWrapperStyle={{ gap: 24 }}
      contentContainerStyle={styles.grid}
      onEndReached={posts.loadMore}
      onEndReachedThreshold={1}
      renderItem={({ item, index }) => (
        <PostTile
          post={item}
          autoFocus={index === 0}
          onPress={() => push({ name: 'post', id: item.id })}
        />
      )}
      ListHeaderComponent={
        <View style={styles.hero}>
          {creator.coverUrl ? (
            <Image
              source={creator.coverUrl}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
            />
          ) : null}
          <View style={styles.heroShade} />
          <Avatar
            name={creator.displayName}
            url={creator.avatarUrl}
            size={96}
          />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={styles.name}>{creator.displayName}</Text>
            <Text style={styles.meta}>
              @{creator.handle} · подписчиков: {creator.subscriberCount}
            </Text>
            {creator.bio ? (
              <Text style={styles.bio} numberOfLines={3}>
                {creator.bio}
              </Text>
            ) : null}
            {creator.viewer?.isOwner ? (
              <Text style={styles.pill}>Это ваша страница</Text>
            ) : sub && isEntitled(sub) ? (
              <Text style={styles.pill}>
                Вы подписаны · «{sub.tier.title}» ·{' '}
                {subscriptionStatusText(sub)}
              </Text>
            ) : null}
          </View>
        </View>
      }
      ListEmptyComponent={
        posts.items === null ? (
          <Loading />
        ) : posts.error ? (
          <Message
            title="Не удалось загрузить посты"
            text={errorText(posts.error)}
          />
        ) : (
          <Message
            title="Постов пока нет"
            text="Автор ещё ничего не опубликовал."
          />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  grid: {
    paddingHorizontal: SAFE,
    paddingTop: SAFE / 2,
    paddingBottom: SAFE,
    gap: 24,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
    padding: 28,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: c.surfaceAlt,
    marginBottom: 4,
  },
  heroShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(13,11,18,0.6)',
  },
  name: { color: c.text, fontSize: 32, fontWeight: '800' },
  meta: { color: c.muted, fontSize: 16 },
  bio: { color: c.text, fontSize: 16, lineHeight: 23, maxWidth: 640 },
  pill: { color: c.brand, fontSize: 16, fontWeight: '600', marginTop: 4 },
});
