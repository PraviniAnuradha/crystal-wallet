import type {
  Allocation,
  AllocationItem,
  Budget,
  CashbackOffer,
  Category,
  KycStatus,
  KycSubmission,
  RiskAssessment,
  Transaction,
  UserProfile,
  Wallet,
} from '@crystal/core';

/** The signed-in user as the apps see it, from either back end. */
export interface SessionUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
}

/** Everything the UI renders, delivered as one consistent snapshot. */
export interface WalletSnapshot {
  status: 'loading' | 'ready' | 'error';
  profile: UserProfile | null;
  wallet: Wallet | null;
  transactions: Transaction[];
  allocations: Map<string, Allocation>;
  offers: CashbackOffer[];
  budgets: Budget[];
  error?: string;
}

export const EMPTY_SNAPSHOT: WalletSnapshot = {
  status: 'loading',
  profile: null,
  wallet: null,
  transactions: [],
  allocations: new Map(),
  offers: [],
  budgets: [],
};

export type PayResult =
  | {
      status: 'paid';
      transactionId: string;
      amountPence: number;
      cashbackPence: number;
      category: Category;
      balancePence: number;
    }
  | { status: 'needs_confirmation'; risk: RiskAssessment };

export interface KycUpload {
  /** A File/Blob on web, a local file URI on mobile. */
  data: Blob | string;
  contentType: string;
}

export type KycDetails = Omit<KycSubmission, 'documentPath' | 'selfiePath'>;

/** A typed error the UI can show directly. Messages are written for customers. */
export class WalletError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'WalletError';
  }
}

export interface AuthApi {
  current(): SessionUser | null;
  onChange(listener: (user: SessionUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<SessionUser>;
  signUp(input: {
    displayName: string;
    email: string;
    password: string;
    marketingConsent: boolean;
  }): Promise<SessionUser>;
  signOut(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  resendVerification(): Promise<void>;
  /** Re-checks email verification (after the user clicks the link). */
  reload(): Promise<SessionUser | null>;
  /** Refreshes the session for Strong Customer Authentication after an app unlock. */
  refreshSession(): Promise<void>;
}

export interface WalletApi {
  readonly mode: 'demo' | 'firebase';
  auth: AuthApi;
  /** Live data for the signed-in user. Returns an unsubscribe function. */
  subscribe(listener: (snapshot: WalletSnapshot) => void): () => void;

  submitKyc(
    details: KycDetails,
    document: KycUpload,
    selfie: KycUpload,
  ): Promise<{ status: KycStatus; reasons?: string[] }>;

  payByQr(input: {
    qr: string;
    amountPence?: number;
    idempotencyKey: string;
    acknowledgeRisk?: boolean;
  }): Promise<PayResult>;
  createPaymentRequest(
    amountPence: number | null,
    reference: string,
  ): Promise<{ qr: string; expiresAt: number }>;
  topUp(amountPence: number, idempotencyKey: string): Promise<{ balancePence: number }>;
  moveCashback(): Promise<{ movedPence: number; balancePence: number }>;

  saveAllocation(
    transactionId: string,
    items: AllocationItem[],
    expectedVersion: number,
  ): Promise<{ version: number }>;
  resetAllocation(transactionId: string): Promise<void>;

  setOfferActive(offerId: string, active: boolean): Promise<void>;
  setBudget(category: Category, limitPence: number | null): Promise<void>;

  /** Merchant QR codes for trying payments in demo/emulator mode. */
  sampleMerchantCodes(): { label: string; qr: string }[];
}
