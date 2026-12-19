import Constants from 'expo-constants';
import type { CourseSummary, LiveView } from '@crevo/shared';
import { useEffect, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Focusable, TvButton } from '../components/Focusable';
import { CourseTile } from '../components/CourseTile';
import { LiveTile } from '../components/LiveTile';
import { PostTile, TILE_WIDTH } from '../components/PostTile';
import { Avatar, Loading, Logo, Message } from '../components/ui';
import { api, errorText, type FeedItem, type MySubscription } from '../lib/api';
import { useAuth } from '../lib/auth';
import { isEntitled, subscriptionStatusText } from '../lib/format';
import { useIsActive, useNav, type HomeTab } from '../lib/nav';
import { c, SAFE } from '../lib/theme';
import { usePaged } from '../lib/usePaged';

const TABS: { key: HomeTab; title: string }[] = [
  { key: 'feed', title: 'Лента' },
  { key: 'courses', title: 'Мои курсы' },
  { key: 'creators', title: 'Мои авторы' },
  { key: 'account', title: 'Аккаунт' },
];

/** Главный экран: меню сверху, под ним лента, авторы или аккаунт. */
export function HomeScreen({ initialTab = 'feed' }: { initialTab?: HomeTab }) {
  const [tab, setTab] = useState<HomeTab>(initialTab);
  return (
    <View style={styles.screen}>
      <View style={styles.top}>
        <Logo size={24} />
        <View style={styles.tabs}>
          {TABS.map((t, i) => (
            <Focusable
              key={t.key}
              // Переключаем раздел, как только на него навели: так принято на ТВ.
              onFocus={() => setTab(t.key)}
              onPress={() => setTab(t.key)}
              autoFocus={i === 0}
              radius={22}
              scale={1}
              style={[
                styles.tab,
                tab === t.key && { backgroundColor: c.surfaceAlt },
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: tab === t.key ? c.text : c.muted },
                ]}
              >
                {t.title}
              </Text>
            </Focusable>
          ))}
        </View>
      </View>
      {tab === 'feed' ? (
        <Feed />
      ) : tab === 'courses' ? (
        <MyCourses />
      ) : tab === 'creators' ? (
        <Creators />
      ) : (
        <Account />
      )}
    </View>
  );
}

function Feed() {
  const { push } = useNav();
  const feed = usePaged<FeedItem>('/me/feed');
  const [resume, setResume] = useState<FeedItem[]>([]);
  const active = useIsActive();
  const wasActive = useRef(active);

  const [lives, setLives] = useState<LiveView[]>([]);

  const loadResume = () =>
    api<{ items: FeedItem[] }>('/me/continue?limit=12')
      .then((r) => setResume(r.items))
      .catch(() => setResume([]));
  // Идущие эфиры и анонсы авторов, на которых подписан зритель. Обновляются раз в минуту.
  const loadLives = () =>
    api<{ live: LiveView[]; upcoming: LiveView[] }>('/live')
      .then((r) => setLives([...r.live, ...r.upcoming]))
      .catch(() => undefined);
  useEffect(() => {
    void loadResume();
    void loadLives();
    const timer = setInterval(() => void loadLives(), 60_000);
    return () => clearInterval(timer);
  }, []);
  // Вернулись с поста или из плеера: обновляем «Продолжить просмотр» и полоски просмотра.
  useEffect(() => {
    if (active && !wasActive.current) {
      void loadResume();
      void loadLives();
      void feed.reload();
    }
    wasActive.current = active;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  if (feed.items === null && !feed.error) return <Loading />;
  if (feed.error && !feed.items?.length)
    return (
      <Message title="Не удалось загрузить ленту" text={errorText(feed.error)}>
        <TvButton title="Обновить" onPress={feed.reload} />
      </Message>
    );
  if (!feed.items?.length && !resume.length && !lives.length)
    return (
      <Message
        title="Лента пока пустая"
        text="Здесь появятся новые посты авторов, на которых вы подписаны."
      />
    );
  return (
    <FlatList
      data={feed.items ?? []}
      keyExtractor={(p) => p.id}
      numColumns={3}
      columnWrapperStyle={{ gap: 24 }}
      contentContainerStyle={styles.grid}
      onEndReached={feed.loadMore}
      onEndReachedThreshold={1}
      ListHeaderComponent={
        resume.length || lives.length ? (
          <View style={{ gap: 14 }}>
            {lives.length > 0 && (
              <>
                <Text style={styles.rowTitle}>
                  <Text style={{ color: '#e5243b' }}>● </Text>
                  Сейчас в эфире
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginHorizontal: -12 }}
                  contentContainerStyle={{ gap: 24, padding: 12 }}
                >
                  {lives.map((l) => (
                    <LiveTile
                      key={l.id}
                      live={l}
                      onPress={() => push({ name: 'live', id: l.id })}
                    />
                  ))}
                </ScrollView>
              </>
            )}
            {resume.length > 0 && (
              <Text style={styles.rowTitle}>Продолжить просмотр</Text>
            )}
            {resume.length > 0 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginHorizontal: -12 }}
                contentContainerStyle={{ gap: 24, padding: 12 }}
              >
                {resume.map((p) => (
                  <PostTile
                    key={p.id}
                    post={p}
                    creator={p.creator}
                    onPress={() => push({ name: 'post', id: p.id })}
                  />
                ))}
              </ScrollView>
            )}
            <Text style={styles.rowTitle}>Лента</Text>
          </View>
        ) : undefined
      }
      renderItem={({ item }) => (
        <PostTile
          post={item}
          creator={item.creator}
          onPress={() => push({ name: 'post', id: item.id })}
        />
      )}
    />
  );
}

/** Курсы, которые зритель купил, начал или получил по подписке. Купить курс на ТВ нельзя. */
function MyCourses() {
  const { push } = useNav();
  const [items, setItems] = useState<CourseSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const active = useIsActive();
  useEffect(() => {
    if (!active) return;
    api<{ items: CourseSummary[] }>('/me/courses')
      .then((r) => setItems(r.items))
      .catch(setError);
  }, [active]);
  if (error)
    return (
      <Message title="Не удалось загрузить курсы" text={errorText(error)} />
    );
  if (!items) return <Loading />;
  if (!items.length)
    return (
      <Message
        title="Курсов пока нет"
        text="Купите курс или подпишитесь на автора на сайте crevo.uz: курс появится здесь."
      />
    );
  return (
    <ScrollView contentContainerStyle={[styles.grid, styles.wrapRow]}>
      {items.map((course) => (
        <CourseTile
          key={course.id}
          course={course}
          onPress={() => push({ name: 'course', id: course.id })}
        />
      ))}
    </ScrollView>
  );
}

function Creators() {
  const { push } = useNav();
  const [subs, setSubs] = useState<MySubscription[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    api<MySubscription[]>('/me/subscriptions')
      .then((all) => setSubs(all.filter(isEntitled)))
      .catch(setError);
  }, []);
  if (error)
    return <Message title="Не удалось загрузить" text={errorText(error)} />;
  if (!subs) return <Loading />;
  if (!subs.length)
    return (
      <Message
        title="Подписок пока нет"
        text="Здесь будут авторы, на которых вы подписаны. Аккаунт общий с сайтом и телефоном."
      />
    );
  return (
    <ScrollView contentContainerStyle={[styles.grid, styles.wrapRow]}>
      {subs.map((s) => (
        <Focusable
          key={s.id}
          onPress={() => push({ name: 'creator', handle: s.creator.handle })}
          style={styles.creator}
        >
          <Avatar
            name={s.creator.displayName}
            url={s.creator.avatarUrl}
            size={72}
          />
          <Text style={styles.creatorName} numberOfLines={1}>
            {s.creator.displayName}
          </Text>
          <Text style={styles.creatorSub} numberOfLines={2}>
            «{s.tier.title}» · {subscriptionStatusText(s)}
          </Text>
        </Focusable>
      ))}
    </ScrollView>
  );
}

function Account() {
  const { me, signOut } = useAuth();
  if (!me) return null;
  return (
    <View style={[styles.grid, { gap: 18, maxWidth: 640 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <Avatar name={me.user.displayName} url={null} size={72} />
        <View style={{ gap: 4 }}>
          <Text style={{ color: c.text, fontSize: 26, fontWeight: '700' }}>
            {me.user.displayName}
          </Text>
          <Text style={{ color: c.muted, fontSize: 17 }}>{me.user.email}</Text>
        </View>
      </View>
      <Text style={{ color: c.muted, fontSize: 17, lineHeight: 25 }}>
        Один аккаунт для телевизора, телефона и сайта Crevo. Чтобы войти под
        другим аккаунтом, выйдите и подтвердите новый код.
      </Text>
      <View style={{ flexDirection: 'row' }}>
        <TvButton
          title="Выйти"
          variant="secondary"
          onPress={() => void signOut()}
        />
      </View>
      <Text style={{ color: c.muted, fontSize: 13 }}>
        Crevo TV {Constants.expoConfig?.version ?? ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 40,
    paddingHorizontal: SAFE,
    paddingTop: SAFE / 2 + 8,
    paddingBottom: 12,
  },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { paddingHorizontal: 20, paddingVertical: 10 },
  tabText: { fontSize: 18, fontWeight: '600' },
  grid: {
    paddingHorizontal: SAFE,
    paddingTop: 16,
    paddingBottom: SAFE,
    gap: 24,
  },
  rowTitle: { color: c.text, fontSize: 20, fontWeight: '700' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
  creator: {
    width: TILE_WIDTH,
    alignItems: 'center',
    padding: 20,
    gap: 8,
    backgroundColor: c.surface,
  },
  creatorName: { color: c.text, fontSize: 18, fontWeight: '700' },
  creatorSub: { color: c.muted, fontSize: 14, textAlign: 'center' },
});
