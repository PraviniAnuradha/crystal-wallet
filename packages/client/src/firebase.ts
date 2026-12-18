import {
  authErrorMessage,
  type Allocation,
  type Budget,
  type CashbackOffer,
  type Transaction,
  type UserProfile,
  type Wallet,
} from '@crystal/core';
import type { FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
  type Functions,
} from 'firebase/functions';
import {
  connectStorageEmulator,
  getStorage,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from 'firebase/storage';
import {
  EMPTY_SNAPSHOT,
  WalletError,
  type AuthApi,
  type KycUpload,
  type SessionUser,
  type WalletApi,
  type WalletSnapshot,
} from './api';
import { Observable, uuid } from './store';

const toSession = (u: User | null): SessionUser | null =>
  u && {
    uid: u.uid,
    email: u.email ?? '',
    emailVerified: u.emailVerified,
    displayName: u.displayName ?? '',
  };

function wrap(e: unknown): never {
  const err = e as { code?: string; message?: string; details?: Record<string, unknown> };
  const code = err.code ?? 'unknown';
  if (code.startsWith('auth/')) throw new WalletError(authErrorMessage(code), code);
  // Callable errors carry customer-safe messages written in the Cloud Functions.
  throw new WalletError(
    err.message ?? 'Something went wrong. Please try again.',
    code.replace('functions/', ''),
    err.details,
  );
}

export interface FirebaseWalletOptions {
  useEmulators?: boolean;
  /** Mobile passes a platform-specific Auth instance (React Native persistence). */
  auth?: Auth;
  /** Upload helper for platforms where a file is a URI (React Native). */
  readUpload?: (upload: KycUpload) => Promise<Blob>;
}

/** Production back end: Firebase Auth + Firestore (live listeners) + callable Cloud Functions. */
export class FirebaseWalletApi implements WalletApi {
  readonly mode = 'firebase' as const;
  private readonly fbAuth: Auth;
  private readonly db: Firestore;
  private readonly fns: Functions;
  private readonly storage: FirebaseStorage;
  private session = new Observable<SessionUser | null>(null);

  constructor(
    app: FirebaseApp,
    private readonly opts: FirebaseWalletOptions = {},
  ) {
    this.fbAuth = opts.auth ?? getAuth(app);
    this.db = getFirestore(app);
    this.fns = getFunctions(app, 'europe-west2');
    this.storage = getStorage(app);
    if (opts.useEmulators) {
      connectAuthEmulator(this.fbAuth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(this.db, '127.0.0.1', 8080);
      connectFunctionsEmulator(this.fns, '127.0.0.1', 5001);
      connectStorageEmulator(this.storage, '127.0.0.1', 9199);
    }
    onAuthStateChanged(this.fbAuth, (u) => this.session.set(toSession(u)));
  }

  auth: AuthApi = {
    current: () => this.session.get(),
    onChange: (l) => this.session.subscribe(l),
    signIn: async (email, password) => {
      try {
        return toSession((await signInWithEmailAndPassword(this.fbAuth, email, password)).user)!;
      } catch (e) {
        return wrap(e);
      }
    },
    signUp: async ({ displayName, email, password }) => {
      try {
        const { user } = await createUserWithEmailAndPassword(this.fbAuth, email, password);
        await updateProfile(user, { displayName });
        await sendEmailVerification(user);
        return toSession(user)!;
      } catch (e) {
        return wrap(e);
      }
    },
    signOut: () => signOut(this.fbAuth),
    sendPasswordReset: async (email) => {
      // Always "succeeds" so the UI never reveals whether an account exists.
      await sendPasswordResetEmail(this.fbAuth, email).catch(() => undefined);
    },
    resendVerification: async () => {
      if (this.fbAuth.currentUser) await sendEmailVerification(this.fbAuth.currentUser).catch(wrap);
    },
    reload: async () => {
      const u = this.fbAuth.currentUser;
      if (!u) return null;
      await u.reload();
      await u.getIdToken(true); // pick up email_verified in the token for security rules
      const s = toSession(u);
      this.session.set(s);
      return s;
    },
    refreshSession: async () => {
      await this.fbAuth.currentUser?.getIdToken(true);
    },
  };

  subscribe(listener: (snapshot: WalletSnapshot) => void): () => void {
    const out = new Observable<WalletSnapshot>(EMPTY_SNAPSHOT);
    const unsubs: (() => void)[] = [];
    const stopAuth = this.session.subscribe((user) => {
      unsubs.splice(0).forEach((u) => u());
      if (!user) return out.set(EMPTY_SNAPSHOT);
      const uid = user.uid;
      const onErr = (e: Error) => out.update((s) => ({ ...s, status: 'error', error: e.message }));
      const merge = (p: Partial<WalletSnapshot>) =>
        out.update((s) => ({ ...s, ...p, status: s.profile || p.profile ? 'ready' : s.status }));

      unsubs.push(
        onSnapshot(
          doc(this.db, `users/${uid}`),
          (d) => merge({ profile: (d.data() as UserProfile) ?? null }),
          onErr,
        ),
      );
      if (!user.emailVerified) return; // rules require a verified email for money data
      unsubs.push(
        onSnapshot(
          doc(this.db, `wallets/${uid}`),
          (d) => merge({ wallet: (d.data() as Wallet) ?? null }),
          onErr,
        ),
        onSnapshot(
          query(
            collection(this.db, `users/${uid}/transactions`),
            orderBy('createdAt', 'desc'),
            limit(500),
          ),
          (q) =>
            merge({
              transactions: q.docs.map((d) => ({ ...(d.data() as Transaction), id: d.id })),
            }),
          onErr,
        ),
        onSnapshot(
          collection(this.db, `users/${uid}/allocations`),
          (q) => merge({ allocations: new Map(q.docs.map((d) => [d.id, d.data() as Allocation])) }),
          onErr,
        ),
        onSnapshot(
          collection(this.db, `users/${uid}/offers`),
          (q) =>
            merge({ offers: q.docs.map((d) => ({ ...(d.data() as CashbackOffer), id: d.id })) }),
          onErr,
        ),
        onSnapshot(
          collection(this.db, `users/${uid}/budgets`),
          (q) => merge({ budgets: q.docs.map((d) => d.data() as Budget) }),
          onErr,
        ),
      );
    });
    const stopOut = out.subscribe(listener);
    return () => {
      stopAuth();
      stopOut();
      unsubs.forEach((u) => u());
    };
  }

  private async call<T>(name: string, data: unknown): Promise<T> {
    try {
      return (await httpsCallable<unknown, T>(this.fns, name)(data)).data;
    } catch (e) {
      return wrap(e);
    }
  }

  async submitKyc(
    details: Parameters<WalletApi['submitKyc']>[0],
    document: KycUpload,
    selfie: KycUpload,
  ) {
    const uid = this.requireUid();
    const upload = async (kind: 'document' | 'selfie', f: KycUpload) => {
      const ext = f.contentType.split('/')[1] ?? 'jpg';
      const path = `kyc/${uid}/${kind}-${uuid()}.${ext}`;
      const blob = typeof f.data === 'string' ? await this.opts.readUpload!(f) : f.data;
      await uploadBytes(ref(this.storage, path), blob, { contentType: f.contentType });
      return path;
    };
    const [documentPath, selfiePath] = await Promise.all([
      upload('document', document),
      upload('selfie', selfie),
    ]);
    return this.call<{ status: UserProfile['kycStatus']; reasons?: string[] }>('submitKyc', {
      ...details,
      documentPath,
      selfiePath,
    });
  }

  payByQr = (input: Parameters<WalletApi['payByQr']>[0]) =>
    this.call<Awaited<ReturnType<WalletApi['payByQr']>>>('payByQr', input);
  createPaymentRequest = (amountPence: number | null, reference: string) =>
    this.call<{ qr: string; expiresAt: number }>('createPaymentRequest', {
      amountPence,
      reference,
    });
  topUp = (amountPence: number, idempotencyKey: string) =>
    this.call<{ balancePence: number }>('topUp', { amountPence, idempotencyKey });
  moveCashback = () => this.call<{ movedPence: number; balancePence: number }>('moveCashback', {});
  saveAllocation = (
    transactionId: string,
    items: Parameters<WalletApi['saveAllocation']>[1],
    expectedVersion: number,
  ) => this.call<{ version: number }>('saveAllocation', { transactionId, items, expectedVersion });
  resetAllocation = async (transactionId: string) => {
    await this.call('resetAllocation', { transactionId });
  };

  async setOfferActive(offerId: string, active: boolean) {
    await updateDoc(doc(this.db, `users/${this.requireUid()}/offers/${offerId}`), { active }).catch(
      wrap,
    );
  }

  async setBudget(category: Budget['category'], limitPence: number | null) {
    const r = doc(this.db, `users/${this.requireUid()}/budgets/${category}`);
    if (limitPence === null) await deleteDoc(r).catch(wrap);
    else await setDoc(r, { category, limitPence, updatedAt: serverTimestamp() }).catch(wrap);
  }

  sampleMerchantCodes() {
    return []; // real merchants present their own codes
  }

  private requireUid(): string {
    const uid = this.fbAuth.currentUser?.uid;
    if (!uid) throw new WalletError('Sign in to continue.', 'unauthenticated');
    return uid;
  }
}
