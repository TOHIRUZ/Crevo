import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Loading } from './components/ui';
import { AuthProvider, useAuth } from './lib/auth';
import { IS_WEB } from './lib/config';
import { ActiveContext, NavProvider, useNav, type Route } from './lib/nav';
import { installSpatialNavigation } from './lib/spatial';
import { c } from './lib/theme';
import { CourseScreen } from './screens/CourseScreen';
import { CreatorScreen } from './screens/CreatorScreen';
import { LessonScreen } from './screens/LessonScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LoginScreen } from './screens/LoginScreen';
import { PhotoScreen } from './screens/PhotoScreen';
import { PlayerScreen } from './screens/PlayerScreen';
import { LiveScreen } from './screens/LiveScreen';
import { PostScreen } from './screens/PostScreen';

/**
 * Crevo для телевизора: Android TV / Google TV (react-native-tvos) и веб-сборка для Samsung Tizen и LG webOS.
 * Приложение только для просмотра: вход по коду с сайта, лента, авторы, посты, видео. Оплаты нет.
 */
export default function App() {
  useEffect(() => (IS_WEB ? installSpatialNavigation() : undefined), []);
  return (
    <View style={styles.root}>
      <AuthProvider>
        <Root />
      </AuthProvider>
      <StatusBar hidden />
    </View>
  );
}

function Root() {
  const { ready, me } = useAuth();
  if (!ready) return <Loading />;
  if (!me) return <LoginScreen />;
  // key: после выхода и нового входа стек экранов начинается заново.
  return (
    <NavProvider key={me.user.id}>
      <Screens />
    </NavProvider>
  );
}

/**
 * Нижние экраны стека остаются смонтированными (скрыты), чтобы по «Назад» лента не грузилась заново
 * и не терялась прокрутка.
 */
function Screens() {
  const { stack } = useNav();
  return (
    <>
      {stack.map((r, i) => (
        <View
          key={i}
          style={[styles.screen, i < stack.length - 1 && styles.hidden]}
        >
          <ActiveContext.Provider value={i === stack.length - 1}>
            <Screen route={r} />
          </ActiveContext.Provider>
        </View>
      ))}
    </>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <HomeScreen initialTab={route.tab} />;
    case 'creator':
      return <CreatorScreen handle={route.handle} />;
    case 'post':
      return <PostScreen id={route.id} />;
    case 'live':
      return <LiveScreen id={route.id} />;
    case 'player':
      return (
        <PlayerScreen
          media={route.media}
          title={route.title}
          startAt={route.startAt}
          progressPostId={route.progressPostId}
          progressLessonId={route.progressLessonId}
        />
      );
    case 'course':
      return <CourseScreen id={route.id} />;
    case 'lesson':
      return <LessonScreen id={route.id} />;
    case 'photo':
      return (
        <PhotoScreen
          url={route.url}
          slides={route.slides}
          slideSec={route.slideSec}
        />
      );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  screen: { ...StyleSheet.absoluteFill, backgroundColor: c.bg },
  hidden: { display: 'none' },
});
