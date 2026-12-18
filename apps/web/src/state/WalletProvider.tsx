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
import { webBiometrics, webStorage } from '../platform/device';

type LockPhase = 'checking' | 'needs_setup' | 'locked' | 'unlocked';

interface WalletContextValue {
  api: WalletApi;
  user: SessionUser | null;
  authReady: boolean;
  snapshot: WalletSnapshot;
  insights: Insights;
  lock: AppLockService;
  lockPhase: LockPhase;
  setLockPhase: (p: LockPhase) => void;
  lockNow: () => void;
  signOut: () => Promise<void>;
  toast: (message: string) => void;
  toastMessage: string | null;
}

const Ctx = createContext<WalletContextValue | null>(null);

export function WalletProvider({ api, children }: { api: WalletApi; children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(api.auth.current());
  const [authReady, setAuthReady] = useState(false);
  const [snapshot, setSnapshot] = useState<WalletSnapshot>(EMPTY_SNAPSHOT);
  const [lockPhase, setLockPhase] = useState<LockPhase>('checking');
  const [toastMessage, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const lock = useMemo(() => new AppLockService(webStorage, webBiometrics), []);

  useEffect(
    () =>
      api.auth.onChange((u) => {
        setUser(u);
        setAuthReady(true);
      }),
    [api],
  );
  useEffect(() => api.subscribe(setSnapshot), [api]);

  // Decide the lock state whenever the signed-in user changes.
  useEffect(() => {
    if (!user) {
      setLockPhase('checking');
      return;
    }
    let cancelled = false;
    void lock.hasPasscode(user.uid).then((has) => {
      if (cancelled) return;
      if (!has) setLockPhase('needs_setup');
      else setLockPhase((p) => (p === 'unlocked' ? p : 'locked'));
    });
    return () => {
      cancelled = true;
    };
  }, [user, lock]);

  // Auto-lock: idle timer, and when the tab is hidden for too long.
  useEffect(() => {
    if (lockPhase !== 'unlocked') return;
    const touch = () => lock.touch();
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = window.setInterval(() => lock.shouldLock() && setLockPhase('locked'), 10_000);
    const onVisible = () =>
      document.visibilityState === 'visible' && lock.shouldLock() && setLockPhase('locked');
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [lockPhase, lock]);

  const toast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  const signOut = useCallback(async () => {
    setLockPhase('checking');
    await api.auth.signOut();
  }, [api]);

  const insights = useMemo(() => deriveInsights(snapshot), [snapshot]);

  const value: WalletContextValue = {
    api,
    user,
    authReady,
    snapshot,
    insights,
    lock,
    lockPhase,
    setLockPhase,
    lockNow: () => setLockPhase('locked'),
    signOut,
    toast,
    toastMessage,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet(): WalletContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWallet must be used inside WalletProvider');
  return v;
}
