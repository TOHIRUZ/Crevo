import { t } from '../../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { CourseSummary } from '@crevo/shared';
import { CourseCard } from '../../components/CourseCard';
import { VideoCard } from '../../components/VideoCard';
import { formatSize, useDownloads } from '../../lib/downloads';
import { api, type FeedItem, type Page } from '../../lib/api';
import { useColors } from '../../lib/theme';

type Shelf = {
  key: 'new' | 'continue' | 'later' | 'history';
  title: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  path: string;
  empty: string;
};

export const SHELVES: Shelf[] = [
  {
    key: 'new',
    title: 'Новые видео',
    icon: 'sparkles-outline',
    path: '/me/new',
    empty:
      'Здесь появятся свежие видео ваших авторов, которые вы ещё не смотрели.',
  },
  {
    key: 'continue',
    title: 'Продолжить просмотр',
    icon: 'play-circle-outline',
    path: '/me/continue',
    empty: 'Здесь появятся видео, которые вы начали, но не досмотрели.',
  },
  {
    key: 'later',
    title: 'Смотреть позже',
    icon: 'time-outline',
    path: '/me/watch-later',
    empty: 'Нажмите на значок часов у публикации, чтобы отложить её.',
  },
  {
    key: 'history',
    title: 'История',
    icon: 'refresh-outline',
    path: '/me/history',
    empty: 'Здесь появится то, что вы открывали.',
  },
];

/** Библиотека: три полки, у каждой «Все». Обновляется при каждом открытии вкладки. */
export default function LibraryScreen() {
  const c = useColors();
  const [data, setData] = useState<Record<string, FeedItem[] | null>>({});
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const downloads = useDownloads();

  const load = useCallback(async () => {
    const entries = await Promise.all(
      SHELVES.map(async (s) => {
        const sep = s.path.includes('?') ? '&' : '?';
        const page = await api<Page<FeedItem>>(`${s.path}${sep}limit=10`).catch(
          () => null,
        );
        return [s.key, page?.items ?? null] as const;
      }),
    );
    setData(Object.fromEntries(entries));
    const mine = await api<{ items: CourseSummary[] }>('/me/courses').catch(
      () => null,
    );
    setCourses(mine?.items ?? []);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.wrap}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          tintColor={c.brand}
        />
      }
    >
      {downloads.supported && (
        <Pressable
          style={[styles.head, { marginBottom: 26 }]}
          onPress={() => router.push('/downloads')}
          accessibilityRole="button"
        >
          <Ionicons name="download-outline" size={22} color={c.brand} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: c.text }]}>
              {t('Скачанные')}
            </Text>
            <Text style={{ color: c.muted, fontSize: 13 }}>
              {downloads.entries.length
                ? t(
                    '{0} · {1} · смотреть без интернета',
                    downloads.entries.length,
                    formatSize(
                      downloads.entries.reduce((n, e) => n + e.sizeBytes, 0),
                    ),
                  )
                : t('Смотрите без интернета')}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.muted} />
        </Pressable>
      )}
      {courses.length > 0 && (
        <View style={styles.shelf}>
          <View style={styles.head}>
            <Ionicons name="school-outline" size={22} color={c.brand} />
            <Text style={[styles.title, { color: c.text }]}>
              {t('Мои курсы')}
            </Text>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}
          >
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} width={240} />
            ))}
          </ScrollView>
        </View>
      )}
      {SHELVES.map((s) => {
        const items = data[s.key];
        return (
          <View key={s.key} style={styles.shelf}>
            <Pressable
              style={styles.head}
              onPress={() => router.push(`/library/${s.key}`)}
            >
              <Ionicons name={s.icon} size={22} color={c.brand} />
              <Text style={[styles.title, { color: c.text }]}>
                {t(s.title)}
              </Text>
              <Text style={[styles.all, { color: c.brand }]}>{t('Все')}</Text>
            </Pressable>
            {items === undefined ? null : items && items.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 12, paddingHorizontal: 16 }}
              >
                {items.map((p) => (
                  <VideoCard key={p.id} post={p} layout="shelf" />
                ))}
              </ScrollView>
            ) : (
              <Text style={[styles.empty, { color: c.muted }]}>
                {t(s.empty)}
              </Text>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingVertical: 12,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  shelf: { gap: 12, marginBottom: 26 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  title: { flex: 1, fontSize: 18, fontWeight: '800' },
  all: { fontSize: 14, fontWeight: '700' },
  empty: { paddingHorizontal: 16, fontSize: 14, lineHeight: 20 },
});
