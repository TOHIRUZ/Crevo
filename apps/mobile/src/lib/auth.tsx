import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  api,
  ApiRequestError,
  setApiToken,
  setUnauthorizedHandler,
  type AuthResult,
  type MeResult,
} from './api';
import { clearAllDownloads } from './downloads';
import { registerForPush, unregisterPush } from './push';
import {
  deleteToken,
  loadCachedMe,
  loadToken,
  saveCachedMe,
  saveToken,
} from './token';

type AuthState = {
  /** null: ещё читаем токен с устройства. */
  ready: boolean;
  me: MeResult | null;
  /** Открыли без интернета по сохранённому входу: работают только скачанные видео. */
  offline: boolean;
  /** Повторить проверку входа, когда появилась сеть. */
  retry: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  /** Удалить аккаунт на сервере и выйти. */
  deleteAccount: (password: string) => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<MeResult | null>(null);
  const [offline, setOffline] = useState(false);

  const fetchMe = useCallback(async () => {
    const result = await api<MeResult>('/me');
    setMe(result);
    setOffline(false);
    await saveCachedMe(JSON.stringify(result)).catch(() => undefined);
  }, []);

  const signOut = useCallback(async () => {
    await unregisterPush();
    setApiToken(null);
    setMe(null);
    setOffline(false);
    await deleteToken();
    await saveCachedMe(null).catch(() => undefined);
    await clearAllDownloads();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      const saved = await loadToken();
      if (saved) {
        setApiToken(saved);
        try {
          await fetchMe();
        } catch (err) {
          // Нет сети: открываем по сохранённому профилю, чтобы были доступны скачанные видео.
          const cached = await loadCachedMe().catch(() => null);
          if (
            err instanceof ApiRequestError &&
            err.code === 'network' &&
            cached
          ) {
            setMe(JSON.parse(cached) as MeResult);
            setOffline(true);
          } else {
            setApiToken(null);
          }
        }
      }
      setReady(true);
    })();
    return () => setUnauthorizedHandler(null);
  }, [signOut, fetchMe]);

  const retry = useCallback(async () => {
    await fetchMe().catch(() => undefined);
  }, [fetchMe]);

  // Вошли: регистрируем телефон для пушей о новых постах (первый раз спросит разрешение).
  const userId = me?.user.id;
  useEffect(() => {
    if (userId && !offline) void registerForPush();
  }, [userId, offline]);

  const finish = useCallback(
    async (res: AuthResult) => {
      await saveToken(res.token);
      setApiToken(res.token);
      await fetchMe();
    },
    [fetchMe],
  );

  const signIn = useCallback(
    async (email: string, password: string) =>
      finish(
        await api<AuthResult>('/auth/login', { body: { email, password } }),
      ),
    [finish],
  );
  const signUp = useCallback(
    async (email: string, password: string, displayName: string) =>
      finish(
        await api<AuthResult>('/auth/register', {
          body: { email, password, displayName },
        }),
      ),
    [finish],
  );

  const deleteAccount = useCallback(
    async (password: string) => {
      await api('/me', { method: 'DELETE', body: { password } });
      await signOut();
    },
    [signOut],
  );

  const value = useMemo(
    () => ({
      ready,
      me,
      offline,
      retry,
      signIn,
      signUp,
      signOut,
      deleteAccount,
    }),
    [ready, me, offline, retry, signIn, signUp, signOut, deleteAccount],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth вне AuthProvider');
  return ctx;
}
