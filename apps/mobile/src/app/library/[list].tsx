import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native';
import { VideoCard } from '../../components/VideoCard';
import { ErrorBox, Loading, Message } from '../../components/ui';
import { api, errorText, type FeedItem } from '../../lib/api';
import { useColors } from '../../lib/theme';
import { usePaged } from '../../lib/usePaged';
import { SHELVES } from '../(tabs)/library';

/** Полный список полки библиотеки; из истории и «Смотреть позже» можно убирать. */
export default function LibraryListScreen() {
  const c = useColors();
  const { list: key } = useLocalSearchParams<{ list: string }>();
  const shelf = SHELVES.find((s) => s.key === key) ?? SHELVES[0];
  const list = usePaged<FeedItem>(shelf.path);
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  const removePath =
    shelf.key === 'history'
      ? (id: string) => `/me/history/${id}`
      : shelf.key === 'later'
        ? (id: string) => `/me/watch-later/${id}`
        : null;

  function remove(id: string) {
    if (!removePath) return;
    setHidden((h) => new Set(h).add(id));
    void api(removePath(id), { method: 'DELETE' }).catch(() => undefined);
  }

  function clearHistory() {
    Alert.alert(
      'Очистить историю?',
      'Список просмотренного удалится на всех устройствах.',
      [
        { text: 'Отмена', style: 'cancel' },
        {
          text: 'Очистить',
          style: 'destructive',
          onPress: () => {
            void api('/me/history', { method: 'DELETE' })
              .then(() => list.reload())
              .catch(() => undefined);
          },
        },
      ],
    );
  }

  if (list.items === null && !list.error) return <Loading />;
  const items = (list.items ?? []).filter((p) => !hidden.has(p.id));

  return (
    <>
      <Stack.Screen
        options={{
          title: shelf.title,
          headerRight:
            shelf.key === 'history' && items.length
              ? () => (
                  <Pressable onPress={clearHistory} hitSlop={10}>
                    <Text style={{ color: c.brand, fontWeight: '700' }}>
                      Очистить
                    </Text>
                  </Pressable>
                )
              : undefined,
        }}
      />
      <FlatList
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{
          paddingVertical: 8,
          maxWidth: 720,
          width: '100%',
          alignSelf: 'center',
        }}
        data={items}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => (
          <VideoCard
            post={item}
            layout="row"
            onRemove={removePath ? () => remove(item.id) : undefined}
          />
        )}
        refreshControl={
          <RefreshControl
            refreshing={list.refreshing}
            onRefresh={list.reload}
            tintColor={c.brand}
          />
        }
        onEndReached={list.loadMore}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          list.error ? <ErrorBox text={errorText(list.error)} /> : undefined
        }
        ListEmptyComponent={
          list.error ? undefined : (
            <View style={{ paddingTop: 60 }}>
              <Message title="Пока пусто" text={shelf.empty} />
            </View>
          )
        }
      />
    </>
  );
}
