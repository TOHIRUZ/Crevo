import { t } from '../../lib/i18n';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { ConversationView, CourseSummary, PostView } from '@crevo/shared';
import { CourseCard } from '../../components/CourseCard';
import { Avatar } from '../../components/Avatar';
import { LiveShelf } from '../../components/LiveCard';
import { useLiveLists } from '../../lib/live';
import { VideoCard } from '../../components/VideoCard';
import { ErrorBox, Loading, Message } from '../../components/ui';
import {
  api,
  ApiRequestError,
  errorText,
  type CreatorPage,
} from '../../lib/api';
import { isEntitled, subscriptionStatusText } from '../../lib/format';
import { useColors } from '../../lib/theme';
import { usePaged } from '../../lib/usePaged';

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};

/** Страница автора: шапка, статус моей подписки и посты (закрытые с замком). */
export default function CreatorScreen() {
  const c = useColors();
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const [creator, setCreator] = useState<CreatorPage | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const lives = useLiveLists(handle);
  const posts = usePaged<PostView>(
    handle ? `/creators/${encodeURIComponent(handle)}/posts` : null,
  );

  useEffect(() => {
    if (!handle) return;
    api<CreatorPage>(`/creators/${encodeURIComponent(handle)}`)
      .then(setCreator)
      .catch(setError);
    api<{ items: CourseSummary[] }>(
      `/creators/${encodeURIComponent(handle)}/courses`,
    )
      .then((r) => setCourses(r.items))
      .catch(() => setCourses([]));
  }, [handle, posts.refreshing]);

  if (error instanceof ApiRequestError && error.status === 404) {
    return (
      <Message
        title={t('Автор не найден')}
        text={t('Страницы @{0} нет или она удалена.', handle)}
      />
    );
  }
  if (error)
    return (
      <Message
        title={t('Не удалось открыть страницу')}
        text={errorText(error)}
      />
    );
  if (!creator) return <Loading />;

  const sub = creator.viewer?.subscription;
  return (
    <>
      <Stack.Screen options={{ title: creator.displayName }} />
      <FlatList
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={styles.list}
        data={posts.items ?? []}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) =>
          creator ? (
            <VideoCard
              post={{
                ...item,
                creator: {
                  id: creator.id,
                  handle: creator.handle,
                  displayName: creator.displayName,
                  avatarUrl: creator.avatarUrl,
                },
              }}
            />
          ) : null
        }
        onEndReached={posts.loadMore}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={posts.refreshing}
            onRefresh={posts.reload}
            tintColor={c.brand}
          />
        }
        ListHeaderComponent={
          <View
            style={{ gap: 12, marginBottom: 16, padding: 12, paddingBottom: 0 }}
          >
            <View
              style={[
                styles.hero,
                { backgroundColor: c.surfaceAlt, borderColor: c.line },
              ]}
            >
              {creator.coverUrl ? (
                <Image
                  source={creator.coverUrl}
                  style={styles.cover}
                  contentFit="cover"
                />
              ) : (
                <View
                  style={[
                    styles.cover,
                    { backgroundColor: c.brand, opacity: 0.85 },
                  ]}
                />
              )}
              <View style={styles.heroBody}>
                <View
                  style={[styles.avatarRing, { borderColor: c.surfaceAlt }]}
                >
                  <Avatar
                    name={creator.displayName}
                    url={creator.avatarUrl}
                    size={84}
                  />
                </View>
                <Text style={[styles.name, { color: c.text }]}>
                  {creator.displayName}
                </Text>
                <Text style={{ color: c.muted, fontSize: 14 }}>
                  @{creator.handle} · {creator.subscriberCount}{' '}
                  {plural(
                    creator.subscriberCount,
                    t('подписчик'),
                    t('подписчика'),
                    t('подписчиков'),
                  )}
                </Text>
                {creator.bio ? (
                  <Text style={[styles.bio, { color: c.text }]}>
                    {creator.bio}
                  </Text>
                ) : null}
                {creator.viewer?.isOwner ? (
                  <Pill text={t('Это ваша страница')} />
                ) : sub && isEntitled(sub) ? (
                  <View style={styles.subRow}>
                    <Pill
                      text={t('Вы подписаны · «{0}»', sub.tier.title)}
                      sub={subscriptionStatusText(sub)}
                    />
                    <Bell
                      on={sub.notify}
                      onToggle={(notify) => {
                        setCreator({
                          ...creator,
                          viewer: creator.viewer && {
                            ...creator.viewer,
                            subscription: { ...sub, notify },
                          },
                        });
                        api(`/me/notifications/creators/${creator.id}`, {
                          method: 'PUT',
                          body: { enabled: notify },
                        }).catch(setError);
                      }}
                    />
                    {creator.acceptMessages && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t('Написать автору')}
                        hitSlop={8}
                        onPress={() => {
                          api<ConversationView>('/conversations', {
                            body: { creatorId: creator.id },
                          })
                            .then((conv) => router.push(`/chat/${conv.id}`))
                            .catch(setError);
                        }}
                        style={[styles.bell, { borderColor: c.brand }]}
                      >
                        <Ionicons
                          name="chatbubble-ellipses-outline"
                          size={20}
                          color={c.brand}
                        />
                      </Pressable>
                    )}
                  </View>
                ) : null}
              </View>
            </View>
            {courses.length > 0 && (
              <View style={{ gap: 10 }}>
                <Text
                  style={{ color: c.text, fontSize: 18, fontWeight: '800' }}
                >
                  {t('Курсы')}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 12 }}
                >
                  {courses.map((course) => (
                    <CourseCard
                      key={course.id}
                      course={course}
                      width={240}
                      showAuthor={false}
                    />
                  ))}
                </ScrollView>
              </View>
            )}
            {posts.error ? <ErrorBox text={errorText(posts.error)} /> : null}
            {lives && (lives.live.length > 0 || lives.upcoming.length > 0) && (
              <View style={{ marginHorizontal: -12 }}>
                <LiveShelf lists={lives} title={t('Эфиры')} withUpcoming />
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          posts.items === null ? (
            <Loading />
          ) : (
            <Message
              title={t('Постов пока нет')}
              text={t('Автор ещё ничего не опубликовал.')}
            />
          )
        }
      />
    </>
  );
}

/** Колокольчик: пуши о новых постах этого автора. */
function Bell({
  on,
  onToggle,
}: {
  on: boolean;
  onToggle: (on: boolean) => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={t('Уведомления о новых постах')}
      onPress={() => onToggle(!on)}
      hitSlop={8}
      style={[
        styles.bell,
        {
          borderColor: on ? c.brand : c.lineStrong,
          backgroundColor: on ? c.brand : 'transparent',
        },
      ]}
    >
      <Ionicons
        name={on ? 'notifications' : 'notifications-off-outline'}
        size={20}
        color={on ? c.onBrand : c.muted}
      />
    </Pressable>
  );
}

function Pill({ text, sub }: { text: string; sub?: string }) {
  const c = useColors();
  return (
    <View style={[styles.pill, { borderColor: c.brand }]}>
      <Text style={{ color: c.brand, fontWeight: '600', fontSize: 14 }}>
        {text}
      </Text>
      {sub ? <Text style={{ color: c.muted, fontSize: 12 }}>{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingBottom: 24,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  hero: { borderWidth: 1, borderRadius: 18, overflow: 'hidden' },
  cover: { width: '100%', height: 120 },
  heroBody: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 18,
    gap: 4,
    marginTop: -46,
  },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bell: {
    width: 42,
    height: 42,
    marginTop: 10,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: { borderWidth: 4, borderRadius: 50 },
  name: { fontSize: 22, fontWeight: '700', marginTop: 6 },
  bio: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 6 },
  pill: {
    flexShrink: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
    marginTop: 10,
  },
});
