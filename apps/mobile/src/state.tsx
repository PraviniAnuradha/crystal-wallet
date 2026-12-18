import {
  AppLockService,
  deriveInsights,
  EMPTY_SNAPSHOT,
  type Insights,
  type SessionUser,
  type WalletApi,
  type WalletSnapshot,
} from '@crystal/client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { nativeBiometrics, secureStorage } from './platform';

export type LockPhase = 'checking' | 'needs_setup' | 'locked' | 'unlocked';

interface Ctx {
  api: WalletApi;
  user: SessionUser | null;
  authReady: boolean;
  snapshot: WalletSnapshot;
  insights: Insights;
  lock: AppLockService;
  lockPhase: LockPhase;
  setLockPhase: (p: LockPhase) => void;
  signOut: () => Promise<void>;
  touch: () => void;
}

const WalletContext = createContext<Ctx | null>(null);

export function WalletProvider({ api, children }: { api: WalletApi; children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(api.auth.current());
  const [authReady, setAuthReady] = useState(false);
  const [snapshot, setSnapshot] = useState<WalletSnapshot>(EMPTY_SNAPSHOT);
  const [lockPhase, setLockPhase] = useState<LockPhase>('checking');
  // 60k PBKDF2 rounds: keeps unlock under ~1s on mid-range phones; the hash also sits in the Keychain/Keystore.
  const lock = useMemo(
    () => new AppLockService(secureStorage, nativeBiometrics, Date.now, 60_000),
    [],
  );
  const backgroundedAt = useRef<number | null>(null);

  useEffect(
    () =>
      api.auth.onChange((u) => {
        setUser(u);
        setAuthReady(true);
      }),
    [api],
  );
  useEffect(() => api.subscribe(setSnapshot), [api]);

  useEffect(() => {
    if (!user) return setLockPhase('checking');
    let live = true;
    void lock
      .hasPasscode(user.uid)
      .then(
        (has) =>
          live && setLockPhase((p) => (!has ? 'needs_setup' : p === 'unlocked' ? p : 'locked')),
      );
    return () => {
      live = false;
    };
  }, [user, lock]);

  // Lock when the app goes to the background (after a 30-second grace period, so
  // opening the camera or a permission prompt does not lock) and when idle.
  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state !== 'active') backgroundedAt.current = Date.now();
      else if (backgroundedAt.current && Date.now() - backgroundedAt.current > 30_000)
        setLockPhase((p) => (p === 'unlocked' ? 'locked' : p));
      else lock.touch();
    };
    const sub = AppState.addEventListener('change', onChange);
    const timer = setInterval(
      () => lock.shouldLock() && setLockPhase((p) => (p === 'unlocked' ? 'locked' : p)),
      10_000,
    );
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [lock]);

  const signOut = useCallback(async () => {
    setLockPhase('checking');
    await api.auth.signOut();
  }, [api]);

  const insights = useMemo(() => deriveInsights(snapshot), [snapshot]);

  return (
    <WalletContext.Provider
      value={{
        api,
        user,
        authReady,
        snapshot,
        insights,
        lock,
        lockPhase,
        setLockPhase,
        signOut,
        touch: () => lock.touch(),
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function useWallet(): Ctx {
  const c = useContext(WalletContext);
  if (!c) throw new Error('useWallet outside WalletProvider');
  return c;
}
