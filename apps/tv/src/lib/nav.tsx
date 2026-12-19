import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { BackHandler } from 'react-native';
import type { MediaView } from '@crevo/shared';
import { IS_WEB } from './config';

/**
 * Навигация ТВ: простой стек экранов. Кнопка «Назад» на пульте закрывает верхний экран.
 * Expo Router здесь не нужен: на ТВ нет ссылок и адресной строки, а стек проще держать под контролем фокуса.
 */
export type Route =
  | { name: 'home'; tab?: HomeTab }
  | { name: 'creator'; handle: string }
  | { name: 'post'; id: string }
  | { name: 'course'; id: string }
  | { name: 'lesson'; id: string }
  | { name: 'live'; id: string }
  | {
      name: 'player';
      media: MediaView;
      title: string;
      /** С какой секунды начать (продолжить просмотр). */
      startAt?: number;
      /** Пост, для которого сохраняем позицию (только главное видео поста). */
      progressPostId?: string;
      /** Урок курса, для которого сохраняем позицию и прохождение. */
      progressLessonId?: string;
    }
  | { name: 'photo'; url: string; slides?: string[]; slideSec?: number };
export type HomeTab = 'feed' | 'courses' | 'creators' | 'account';

type Nav = {
  stack: Route[];
  route: Route;
  depth: number;
  push: (r: Route) => void;
  back: () => boolean;
  reset: () => void;
};

const NavContext = createContext<Nav | null>(null);

/** Коды кнопки «Назад» на пультах в браузере: Samsung Tizen 10009, LG webOS 461. */
const WEB_BACK_KEYS = new Set([10009, 461, 27, 8]);

/** «Назад» на главном экране: закрыть приложение, как принято на телевизорах. */
function exitTvApp() {
  const g = globalThis as {
    tizen?: { application: { getCurrentApplication(): { exit(): void } } };
    webOS?: { platformBack?: () => void };
  };
  try {
    if (g.tizen) g.tizen.application.getCurrentApplication().exit();
    else g.webOS?.platformBack?.();
  } catch {
    // Обычный браузер: закрывать нечего.
  }
}

export function NavProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);

  const push = useCallback((r: Route) => setStack((s) => [...s, r]), []);
  const reset = useCallback(() => setStack([{ name: 'home' }]), []);
  const depth = stack.length;
  const back = useCallback(() => {
    if (depth <= 1) return false;
    setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
    return true;
  }, [depth]);

  useEffect(() => {
    if (IS_WEB) {
      const onKey = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        const typing =
          target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
        if (!WEB_BACK_KEYS.has(e.keyCode) || (typing && e.keyCode === 8))
          return;
        if (depth > 1) {
          e.preventDefault();
          setStack((s) => s.slice(0, -1));
        } else if (e.keyCode === 10009 || e.keyCode === 461) {
          exitTvApp();
        }
      };
      window.addEventListener('keydown', onKey);
      return () => window.removeEventListener('keydown', onKey);
    }
    // На главном экране «Назад» отдаём системе: приложение сворачивается, как принято на Android TV.
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (depth <= 1) return false;
      setStack((s) => s.slice(0, -1));
      return true;
    });
    return () => sub.remove();
  }, [depth]);

  const value = useMemo(
    () => ({ stack, route: stack[stack.length - 1], depth, push, back, reset }),
    [stack, depth, push, back, reset],
  );
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}

/** Экран сейчас наверху стека (нижние экраны смонтированы, но скрыты). */
export const ActiveContext = createContext(true);
export function useIsActive() {
  return useContext(ActiveContext);
}

export function useNav() {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error('useNav вне NavProvider');
  return ctx;
}
