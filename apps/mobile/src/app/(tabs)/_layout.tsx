import { t } from '../../lib/i18n';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs } from 'expo-router';
import { Pressable, Text, View, type ColorValue } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/auth';
import { useUnreadMessages } from '../../lib/messages';
import { useColors } from '../../lib/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const icon =
  (name: IconName) =>
  ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={name} color={color as string} size={size} />
  );

/** Открыли без интернета: подсказка про скачанные видео и кнопка «Повторить». */
function OfflineBanner() {
  const c = useColors();
  const { offline, retry } = useAuth();
  if (!offline) return null;
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: c.surfaceAlt }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 10,
        }}
      >
        <Ionicons name="cloud-offline-outline" size={20} color={c.muted} />
        <Text style={{ color: c.text, flex: 1, fontSize: 14 }}>
          {t('Нет интернета. Доступны скачанные видео.')}
        </Text>
        <Pressable onPress={() => router.push('/downloads')} hitSlop={8}>
          <Text style={{ color: c.brand, fontWeight: '700' }}>
            {t('Открыть')}
          </Text>
        </Pressable>
        <Pressable onPress={() => void retry()} hitSlop={8}>
          <Ionicons name="refresh" size={20} color={c.brand} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

export default function TabsLayout() {
  const c = useColors();
  const unread = useUnreadMessages();
  return (
    <View style={{ flex: 1 }}>
      <OfflineBanner />
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: c.brand,
          tabBarInactiveTintColor: c.muted,
          tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.line },
          headerShadowVisible: false,
          headerTitleStyle: { fontWeight: '700' },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t('Главная'),
            tabBarIcon: icon('home-outline'),
            headerTitle: 'Crevo',
            headerTitleStyle: { fontWeight: '800', fontSize: 22 },
            headerRight: () => (
              <Pressable
                onPress={() => router.push('/search')}
                hitSlop={10}
                style={{ paddingHorizontal: 16 }}
                accessibilityLabel={t('Поиск')}
              >
                <Ionicons name="search" size={22} color={c.text} />
              </Pressable>
            ),
          }}
        />
        <Tabs.Screen
          name="feed"
          options={{ title: t('Подписки'), tabBarIcon: icon('albums-outline') }}
        />
        <Tabs.Screen
          name="messages"
          options={{
            title: t('Сообщения'),
            tabBarIcon: icon('chatbubble-ellipses-outline'),
            tabBarBadge:
              unread > 0 ? (unread > 50 ? '50+' : unread) : undefined,
            tabBarBadgeStyle: { backgroundColor: c.brand2, color: '#fff' },
          }}
        />
        <Tabs.Screen
          name="library"
          options={{
            title: t('Библиотека'),
            tabBarIcon: icon('library-outline'),
          }}
        />
        <Tabs.Screen
          name="account"
          options={{
            title: t('Профиль'),
            tabBarIcon: icon('person-circle-outline'),
          }}
        />
        {/* Список подписок открывается из профиля. */}
        <Tabs.Screen
          name="subscriptions"
          options={{ title: t('Мои подписки'), href: null }}
        />
      </Tabs>
    </View>
  );
}
