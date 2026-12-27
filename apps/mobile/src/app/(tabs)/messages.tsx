import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { ConversationSide, ConversationView } from '@crevo/shared';
import { Avatar } from '../../components/Avatar';
import { ErrorBox, Loading, Message } from '../../components/ui';
import { api, errorText, type Page } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { t } from '../../lib/i18n';
import { listTime, previewText, useMessagesRefresh } from '../../lib/messages';
import { useColors } from '../../lib/theme';

/** Личные сообщения: у зрителя переписки с авторами, у автора ещё и с подписчиками. */
export default function MessagesScreen() {
  const c = useColors();
  const { me } = useAuth();
  const isCreator = Boolean(me?.creatorProfile);
  const [picked, setPicked] = useState<ConversationSide | null>(null);
  const side = picked ?? (isCreator ? 'creator' : 'fan');
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {isCreator && (
        <View style={styles.tabs}>
          {(
            [
              ['creator', t('Подписчики')],
              ['fan', t('Мои авторы')],
            ] as const
          ).map(([value, label]) => (
            <Pressable
              key={value}
              onPress={() => setPicked(value)}
              accessibilityRole="tab"
              accessibilityState={{ selected: side === value }}
              style={[
                styles.tab,
                { backgroundColor: side === value ? c.text : c.surfaceAlt },
              ]}
            >
              <Text
                style={{
                  color: side === value ? c.bg : c.text,
                  fontWeight: '600',
                }}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      <Conversations key={side} side={side} />
    </View>
  );
}

function Conversations({ side }: { side: ConversationSide }) {
  const c = useColors();
  const [items, setItems] = useState<ConversationView[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [paged, setPaged] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await api<Page<ConversationView>>(
        `/conversations?as=${side}`,
      );
      setItems((prev) => {
        // Подгруженные старые страницы остаются под обновлённой первой.
        if (!prev || !paged) return page.items;
        const fresh = new Set(page.items.map((x) => x.id));
        return [...page.items, ...prev.filter((x) => !fresh.has(x.id))];
      });
      if (!paged) setCursor(page.nextCursor);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [side, paged]);
  useMessagesRefresh(
    15_000,
    useCallback(() => void load(), [load]),
  );

  async function more() {
    if (!cursor) return;
    setCursor(null);
    try {
      const page = await api<Page<ConversationView>>(
        `/conversations?as=${side}&cursor=${encodeURIComponent(cursor)}`,
      );
      setPaged(true);
      setItems((prev) => {
        const have = new Set(prev?.map((x) => x.id));
        return [...(prev ?? []), ...page.items.filter((x) => !have.has(x.id))];
      });
      setCursor(page.nextCursor);
    } catch {
      setCursor(cursor);
    }
  }

  if (!items) return error ? <ErrorBox text={errorText(error)} /> : <Loading />;
  return (
    <FlatList
      data={items}
      keyExtractor={(x) => x.id}
      contentContainerStyle={styles.list}
      onEndReached={() => void more()}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={c.brand}
          onRefresh={() => {
            setRefreshing(true);
            void load().finally(() => setRefreshing(false));
          }}
        />
      }
      ListEmptyComponent={
        <Message
          title={t('Пока нет сообщений')}
          text={
            side === 'fan'
              ? t(
                  'Написать автору можно с его страницы, пока действует подписка.',
                )
              : t('Здесь появятся сообщения подписчиков.')
          }
        />
      }
      renderItem={({ item: x }) => (
        <Pressable
          onPress={() => router.push(`/chat/${x.id}`)}
          style={({ pressed }) => [
            styles.row,
            pressed && { backgroundColor: c.surfaceAlt },
          ]}
        >
          <Avatar name={x.peer.name} url={x.peer.avatarUrl} size={50} />
          <View style={{ flex: 1, gap: 3 }}>
            <View style={styles.line}>
              <Text numberOfLines={1} style={[styles.name, { color: c.text }]}>
                {x.peer.name}
              </Text>
              <Text style={{ color: c.muted, fontSize: 13 }}>
                {x.last ? listTime(x.last.createdAt) : ''}
              </Text>
            </View>
            <View style={styles.line}>
              <Text
                numberOfLines={1}
                style={{
                  flex: 1,
                  fontSize: 15,
                  color: x.unread ? c.text : c.muted,
                  fontWeight: x.unread ? '600' : '400',
                }}
              >
                {previewText(x.last)}
              </Text>
              {x.unread > 0 && (
                <Text style={[styles.badge, { backgroundColor: c.brand2 }]}>
                  {x.unread > 99 ? '99+' : x.unread}
                </Text>
              )}
            </View>
          </View>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', gap: 8, padding: 12, paddingBottom: 4 },
  tab: {
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 19,
    justifyContent: 'center',
  },
  list: {
    padding: 8,
    flexGrow: 1,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    borderRadius: 14,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flex: 1, fontSize: 16, fontWeight: '700' },
  badge: {
    minWidth: 21,
    height: 21,
    lineHeight: 21,
    paddingHorizontal: 6,
    borderRadius: 11,
    overflow: 'hidden',
    textAlign: 'center',
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
  },
});
