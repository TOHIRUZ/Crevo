import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Tabs } from 'expo-router';
import { Pressable, type ColorValue } from 'react-native';
import { useColors } from '../../lib/theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const icon =
  (name: IconName) =>
  ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={name} color={color as string} size={size} />
  );

export default function TabsLayout() {
  const c = useColors();
  return (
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
          title: 'Главная',
          tabBarIcon: icon('home-outline'),
          headerTitle: 'Crevo',
          headerTitleStyle: { fontWeight: '800', fontSize: 22 },
          headerRight: () => (
            <Pressable
              onPress={() => router.push('/search')}
              hitSlop={10}
              style={{ paddingHorizontal: 16 }}
              accessibilityLabel="Поиск"
            >
              <Ionicons name="search" size={22} color={c.text} />
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen
        name="feed"
        options={{ title: 'Подписки', tabBarIcon: icon('albums-outline') }}
      />
      <Tabs.Screen
        name="library"
        options={{ title: 'Библиотека', tabBarIcon: icon('library-outline') }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Профиль',
          tabBarIcon: icon('person-circle-outline'),
        }}
      />
      {/* Список подписок открывается из профиля. */}
      <Tabs.Screen
        name="subscriptions"
        options={{ title: 'Мои подписки', href: null }}
      />
    </Tabs>
  );
}
