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
import { LiveShelf } from '../../components/LiveCard';
import { VideoCard } from '../../components/VideoCard';
import { ErrorBox, Loading, Message } from '../../components/ui';
import { api, errorText, type FeedItem } from '../../lib/api';
import { useLiveLists } from '../../lib/live';
import { useColors } from '../../lib/theme';
import { usePaged } from '../../lib/usePaged';

const KINDS = [
  { id: '', label: 'Все' },
  { id: 'video', label: 'Видео' },
  { id: 'photo', label: 'Фото' },
  { id: 'text', label: 'Тексты' },
] as const;

/** Главная: «Продолжить просмотр» и новые публикации всех авторов. */
export default function HomeScreen() {
  const c = useColors();
  const [kind, setKind] = useState('');
  const list = usePaged<FeedItem>(kind ? `/explore?kind=${kind}` : '/explore');
  const [resume, setResume] = useState<FeedItem[]>([]);
  const [fresh, setFresh] = useState<FeedItem[]>([]);
  const lives = useLiveLists(undefined, list.refreshing);

  useEffect(() => {
    api<{ items: FeedItem[] }>('/me/continue?limit=8')
      .then((r) => setResume(r.items))
      .catch(() => setResume([]));
    api<{ items: FeedItem[] }>('/me/new?limit=8')
      .then((r) => setFresh(r.items))
      .catch(() => setFresh([]));
  }, [list.refreshing]);

  if (list.items === null && !list.error) return <Loading />;

  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.list}
      data={list.items ?? []}
      keyExtractor={(p) => p.id}
      renderItem={({ item }) => <VideoCard post={item} />}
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
        <>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chips}
          >
            {KINDS.map((k) => {
              const on = k.id === kind;
              return (
                <Pressable
                  key={k.id}
                  onPress={() => setKind(k.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: on ? c.text : c.surfaceAlt,
                      borderColor: on ? c.text : c.line,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: on ? c.bg : c.text,
                      fontWeight: '600',
                      fontSize: 14,
                    }}
                  >
                    {t(k.label)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {list.error ? <ErrorBox text={errorText(list.error)} /> : null}
          {!kind && <LiveShelf lists={lives} title={t('Сейчас в эфире')} />}
          {!kind && fresh.length > 0 && (
            <View style={[styles.shelf, { borderBottomColor: c.line }]}>
              <Pressable
                onPress={() => router.push('/library/new')}
                style={styles.shelfHead}
              >
                <Text style={[styles.shelfTitle, { color: c.text }]}>
                  {t('Новые видео')}
                </Text>
                <Text style={{ color: c.brand, fontWeight: '700' }}>
                  {t('Все')}
                </Text>
              </Pressable>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 12, paddingHorizontal: 12 }}
              >
                {fresh.map((p) => (
                  <VideoCard key={p.id} post={p} layout="shelf" />
                ))}
              </ScrollView>
            </View>
          )}
          {!kind && resume.length > 0 && (
            <View style={[styles.shelf, { borderBottomColor: c.line }]}>
              <Text style={[styles.shelfTitle, { color: c.text }]}>
                {t('Продолжить просмотр')}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 12, paddingHorizontal: 12 }}
              >
                {resume.map((p) => (
                  <VideoCard key={p.id} post={p} layout="shelf" />
                ))}
              </ScrollView>
            </View>
          )}
        </>
      }
      ListEmptyComponent={
        list.error ? undefined : (
          <View style={{ paddingTop: 60 }}>
            <Message
              title={t('Здесь пока пусто')}
              text={t(
                'Как только авторы что-нибудь опубликуют, это появится на главной.',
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
  chips: { gap: 8, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 12 },
  chip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: 'center',
  },
  shelf: { paddingBottom: 18, marginBottom: 18, borderBottomWidth: 1, gap: 12 },
  shelfHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 12,
  },
  shelfTitle: { fontSize: 19, fontWeight: '800', paddingHorizontal: 12 },
});
