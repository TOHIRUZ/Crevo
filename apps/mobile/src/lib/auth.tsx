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
  setApiToken,
  setUnauthorizedHandler,
  type AuthResult,
  type MeResult,
} from './api';
import { registerForPush, unregisterPush } from './push';
import { deleteToken, loadToken, saveToken } from './token';

type AuthState = {
  /** null: ещё читаем токен с устройства. */
  ready: boolean;
  me: MeResult | null;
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

  const signOut = useCallback(async () => {
    await unregisterPush();
    setApiToken(null);
    setMe(null);
    await deleteToken();
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      const saved = await loadToken();
      if (saved) {
        setApiToken(saved);
        try {
          setMe(await api<MeResult>('/me'));
        } catch {
          // Нет сети: не выкидываем из аккаунта, но и показать ленту не можем. Просим войти снова.
          setApiToken(null);
        }
      }
      setReady(true);
    })();
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  // Вошли: регистрируем телефон для пушей о новых постах (первый раз спросит разрешение).
  const userId = me?.user.id;
  useEffect(() => {
    if (userId) void registerForPush();
  }, [userId]);

  const finish = useCallback(async (res: AuthResult) => {
    await saveToken(res.token);
    setApiToken(res.token);
    setMe(await api<MeResult>('/me'));
  }, []);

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
    () => ({ ready, me, signIn, signUp, signOut, deleteAccount }),
    [ready, me, signIn, signUp, signOut, deleteAccount],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth вне AuthProvider');
  return ctx;
}
