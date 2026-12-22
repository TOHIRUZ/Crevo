import { t } from '../lib/i18n';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';
import { Loading } from '../components/ui';
import { AuthProvider, useAuth } from '../lib/auth';
import { LangProvider } from '../lib/i18n';
import { DownloadsProvider } from '../lib/downloads';
import { useOpenFromPush } from '../lib/push';
import { useColors } from '../lib/theme';

export default function RootLayout() {
  const scheme = useColorScheme();
  const c = useColors();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          primary: c.brand,
          background: c.bg,
          card: c.bg,
          text: c.text,
          border: c.line,
        },
      }}
    >
      <LangProvider>
        <AuthProvider>
          <Routes />
        </AuthProvider>
      </LangProvider>
      <StatusBar style="auto" />
    </ThemeProvider>
  );
}

/** Без входа доступны только экраны входа и регистрации. */
function Routes() {
  const { ready, me } = useAuth();
  if (!ready) return <Loading />;
  const signedIn = Boolean(me);
  useOpenFromPush(ready && signedIn);
  return (
    <DownloadsProvider userId={me?.user.id ?? null}>
      <Stack
        screenOptions={{
          headerBackButtonDisplayMode: 'minimal',
          headerShadowVisible: false,
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="c/[handle]" options={{ title: '' }} />
          <Stack.Screen name="post/[id]" options={{ title: '' }} />
          <Stack.Screen name="course/[id]" options={{ title: '' }} />
          <Stack.Screen name="lesson/[id]" options={{ title: '' }} />
          <Stack.Screen name="live/[id]" options={{ title: '' }} />
          <Stack.Screen name="chat/[id]" options={{ title: '' }} />
          <Stack.Screen name="search" options={{ title: t('Поиск') }} />
          <Stack.Screen name="library/[list]" options={{ title: '' }} />
          <Stack.Screen name="downloads" options={{ title: t('Скачанные') }} />
          <Stack.Screen
            name="offline/[id]"
            options={{ title: '', headerTransparent: false }}
          />
          <Stack.Screen
            name="notifications"
            options={{ title: t('Уведомления') }}
          />
          <Stack.Screen
            name="delete-account"
            options={{ title: t('Удаление аккаунта') }}
          />
          <Stack.Screen
            name="photo"
            options={{
              presentation: 'fullScreenModal',
              headerShown: false,
              animation: 'fade',
            }}
          />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="signup" options={{ title: t('Регистрация') }} />
        </Stack.Protected>
      </Stack>
    </DownloadsProvider>
  );
}
