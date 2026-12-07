import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, setApiToken, setUnauthorizedHandler, type MeResult } from './api';
import { deleteToken, loadToken, saveToken } from './token';

type AuthState = {
  ready: boolean;
  me: MeResult | null;
  /** Токен, полученный после подтверждения кода на сайте. */
  signInWithToken: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/** На ТВ нет входа по паролю: только код, подтверждённый на сайте (экран LoginScreen). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<MeResult | null>(null);

  const signOut = useCallback(async () => {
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
          setApiToken(null);
        }
      }
      setReady(true);
    })();
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  const signInWithToken = useCallback(async (token: string) => {
    await saveToken(token);
    setApiToken(token);
    setMe(await api<MeResult>('/me'));
  }, []);

  const value = useMemo(
    () => ({ ready, me, signInWithToken, signOut }),
    [ready, me, signInWithToken, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth вне AuthProvider');
  return ctx;
}
