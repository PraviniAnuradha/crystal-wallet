import {
  buildDemoDataset,
  CATEGORY_META,
  decodeQr,
  encodeQr,
  extractFeatures,
  kycSubmissionSchema,
  percentOf,
  predictCategory,
  scoreRisk,
  signUpSchema,
  validateAllocation,
  type Allocation,
  type AllocationItem,
  type CategoriserModel,
  type Category,
  type KycStatus,
  type Transaction,
} from '@crystal/core';
import modelJson from '@crystal/core/model/categoriser.json';
import {
  EMPTY_SNAPSHOT,
  WalletError,
  type AuthApi,
  type KycDetails,
  type KycUpload,
  type PayResult,
  type SessionUser,
  type WalletApi,
  type WalletSnapshot,
} from './api';
import { Observable } from './store';

const model = modelJson as unknown as CategoriserModel;

export const DEMO_EMAIL = 'demo@crystalwallet.test';
export const DEMO_PASSWORD = 'Crystal-Demo-2026';

const MERCHANTS: Record<string, { name: string; category?: Category }> = {
  m_bramble: { name: 'Bramble & Co. Coffee', category: 'eating_out' },
  m_meadow: { name: 'Meadow Superstore', category: 'groceries' },
  m_wellspring: { name: 'Wellspring Pharmacy' }, // no merchant code: the ML model decides
  m_quickgift: { name: 'QuickGift Cards Online' },
};

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms));

interface Account {
  user: SessionUser;
  password: string;
  snapshot: WalletSnapshot;
  idempotency: Map<string, unknown>;
}

/**
 * Fully working in-memory back end. Follows the SAME rules as the Cloud Functions
 * (shared validation from @crystal/core), so the demo behaves like production,
 * including KYC gating, fraud checks, idempotency and bill-split validation.
 */
export class DemoWalletApi implements WalletApi {
  readonly mode = 'demo' as const;
  private accounts = new Map<string, Account>();
  private session = new Observable<SessionUser | null>(null);
  private data = new Observable<WalletSnapshot>(EMPTY_SNAPSHOT);
  private nextId = 1;

  constructor(private readonly today = new Date()) {
    const demo = buildDemoDataset(today);
    this.accounts.set(DEMO_EMAIL, {
      user: {
        uid: demo.profile.uid,
        email: DEMO_EMAIL,
        emailVerified: true,
        displayName: demo.profile.displayName,
      },
      password: DEMO_PASSWORD,
      idempotency: new Map(),
      snapshot: {
        status: 'ready',
        profile: { ...demo.profile, email: DEMO_EMAIL },
        wallet: demo.wallet,
        transactions: demo.transactions,
        allocations: new Map(demo.allocations.map((a) => [a.transactionId, a])),
        offers: demo.offers,
        // Budgets cover every regular category, so the overall forecast compares like with like.
        budgets: [
          { category: 'groceries', limitPence: 45_000 },
          { category: 'bills', limitPence: 16_000 },
          { category: 'eating_out', limitPence: 12_000 },
          { category: 'transport', limitPence: 12_000 },
          { category: 'clothing', limitPence: 8_000 },
          { category: 'shopping', limitPence: 6_000 },
          { category: 'health', limitPence: 4_000 },
          { category: 'entertainment', limitPence: 5_000 },
        ],
      },
    });
  }

  // ── Auth ──────────────────────────────────────────────────────────────────
  auth: AuthApi = {
    current: () => this.session.get(),
    onChange: (l) => this.session.subscribe(l),
    signIn: async (email, password) => {
      await wait(400);
      const acc = this.accounts.get(email.trim().toLowerCase());
      if (!acc || acc.password !== password) {
        throw new WalletError(
          'The email or password is not right. Check them and try again.',
          'auth/invalid-credential',
        );
      }
      this.activate(acc);
      return acc.user;
    },
    signUp: async (input) => {
      const parsed = signUpSchema.safeParse({ ...input, acceptTerms: true });
      if (!parsed.success)
        throw new WalletError(
          parsed.error.issues[0]?.message ?? 'Invalid details',
          'invalid-argument',
        );
      await wait(500);
      const email = parsed.data.email;
      if (this.accounts.has(email)) {
        throw new WalletError(
          'If that email can be used, we have sent next steps to it.',
          'auth/email-already-in-use',
        );
      }
      const uid = `demo-${this.nextId++}`;
      const now = new Date().toISOString();
      const acc: Account = {
        user: { uid, email, emailVerified: false, displayName: parsed.data.displayName },
        password: input.password,
        idempotency: new Map(),
        snapshot: {
          status: 'ready',
          profile: {
            uid,
            email,
            displayName: parsed.data.displayName,
            kycStatus: 'not_started',
            createdAt: now,
            marketingConsent: input.marketingConsent,
          },
          wallet: {
            uid,
            balancePence: 0,
            cashbackPence: 0,
            currency: 'GBP',
            accountLast4: '7316',
            frozen: false,
            updatedAt: now,
          },
          transactions: [],
          allocations: new Map(),
          offers: buildDemoDataset().offers.map((o) => ({ ...o, active: false })),
          budgets: [],
        },
      };
      this.accounts.set(email, acc);
      this.activate(acc);
      return acc.user;
    },
    signOut: async () => {
      this.session.set(null);
      this.data.set(EMPTY_SNAPSHOT);
    },
    sendPasswordReset: async () => {
      await wait();
    },
    resendVerification: async () => {
      await wait();
    },
    reload: async () => {
      // Demo: treat the verification link as clicked.
      const acc = this.current();
      acc.user = { ...acc.user, emailVerified: true };
      this.session.set(acc.user);
      return acc.user;
    },
    refreshSession: async () => {},
  };

  subscribe(listener: (s: WalletSnapshot) => void): () => void {
    return this.data.subscribe(listener);
  }

  // ── KYC ───────────────────────────────────────────────────────────────────
  async submitKyc(
    details: KycDetails,
    _document: KycUpload,
    _selfie: KycUpload,
  ): Promise<{ status: KycStatus; reasons?: string[] }> {
    const acc = this.current();
    const parsed = kycSubmissionSchema().safeParse({
      ...details,
      documentPath: `kyc/${acc.user.uid}/document-1.jpg`,
      selfiePath: `kyc/${acc.user.uid}/selfie-1.jpg`,
    });
    if (!parsed.success)
      throw new WalletError(
        parsed.error.issues[0]?.message ?? 'Check your details',
        'invalid-argument',
      );
    this.patch((s) => ({ ...s, profile: s.profile && { ...s.profile, kycStatus: 'pending' } }));
    await wait(1800); // provider checks
    const last = details.legalLastName.toLowerCase();
    const status: KycStatus = last.startsWith('reject')
      ? 'rejected'
      : last.startsWith('review')
        ? 'manual_review'
        : 'approved';
    this.patch((s) => ({
      ...s,
      profile: s.profile && {
        ...s.profile,
        kycStatus: status,
        displayName: `${details.legalFirstName} ${details.legalLastName}`,
      },
    }));
    return {
      status,
      reasons:
        status === 'rejected'
          ? ['document_unreadable']
          : status === 'manual_review'
            ? ['sanctions_possible_match']
            : [],
    };
  }

  // ── Money ─────────────────────────────────────────────────────────────────
  async payByQr(input: {
    qr: string;
    amountPence?: number;
    idempotencyKey: string;
    acknowledgeRisk?: boolean;
  }): Promise<PayResult> {
    const acc = this.requireApproved();
    const cached = acc.idempotency.get(input.idempotencyKey);
    if (cached) return cached as PayResult;
    await wait(600);

    const decoded = decodeQr(input.qr);
    if (!decoded.ok) {
      const msg = {
        not_crystal: 'This is not a Crystal Wallet payment code.',
        damaged: 'This code could not be read.',
        expired: 'This payment code has expired.',
        invalid: 'This payment code is not valid.',
      };
      throw new WalletError(msg[decoded.reason], 'invalid-argument');
    }
    const amount = decoded.payload.amountPence ?? input.amountPence;
    if (!amount) throw new WalletError('Enter an amount to pay.', 'invalid-argument');
    const merchant = MERCHANTS[decoded.payload.payeeId];
    if (!merchant) throw new WalletError('We could not find who you are paying.', 'not-found');

    const s = acc.snapshot;
    const wallet = s.wallet!;
    if (wallet.balancePence < amount)
      throw new WalletError(
        'You do not have enough money for this payment.',
        'failed-precondition',
      );

    const createdAt = new Date().toISOString();
    const risk = scoreRisk(
      extractFeatures(
        { amountPence: -amount, merchantName: merchant.name, createdAt },
        s.transactions,
        wallet.balancePence,
      ),
    );
    if (risk.level === 'high' && !input.acknowledgeRisk)
      return { status: 'needs_confirmation', risk };

    const prediction = merchant.category
      ? null
      : predictCategory(model, merchant.name, 'QR PAYMENT');
    const offer = s.offers.find((o) => o.active && o.merchantName === merchant.name);
    const cashbackPence = percentOf(amount, offer?.ratePercent ?? 1);
    const tx: Transaction = {
      id: `qr${this.nextId++}`,
      uid: acc.user.uid,
      amountPence: -amount,
      merchantName: merchant.name,
      merchantId: decoded.payload.payeeId,
      description: 'QR PAYMENT',
      method: 'qr_payment',
      category: merchant.category ?? prediction!.category,
      categorySource: merchant.category ? 'merchant_code' : 'model',
      categoryConfidence: prediction ? Number(prediction.confidence.toFixed(3)) : undefined,
      cashbackPence,
      reference: `QR-${Date.now().toString(36).toUpperCase()}`,
      createdAt,
      risk,
    };
    const balancePence = wallet.balancePence - amount;
    this.patch((x) => ({
      ...x,
      transactions: [tx, ...x.transactions],
      wallet: {
        ...wallet,
        balancePence,
        cashbackPence: wallet.cashbackPence + cashbackPence,
        updatedAt: createdAt,
      },
    }));
    const result: PayResult = {
      status: 'paid',
      transactionId: tx.id,
      amountPence: amount,
      cashbackPence,
      category: tx.category,
      balancePence,
    };
    acc.idempotency.set(input.idempotencyKey, result);
    return result;
  }

  async createPaymentRequest(amountPence: number | null, reference: string) {
    const acc = this.requireApproved();
    const expiresAt = Math.floor(Date.now() / 1000) + 15 * 60;
    return {
      qr: encodeQr({
        type: 'person',
        payeeId: acc.user.uid.replace(/[^\w-]/g, ''),
        amountPence,
        reference,
        expiresAt,
      }),
      expiresAt,
    };
  }

  async topUp(amountPence: number, idempotencyKey: string) {
    const acc = this.requireApproved();
    const cached = acc.idempotency.get(idempotencyKey);
    if (cached) return cached as { balancePence: number };
    if (!Number.isInteger(amountPence) || amountPence < 500 || amountPence > 50_000) {
      throw new WalletError('Top up between £5 and £500.', 'invalid-argument');
    }
    await wait(500);
    const createdAt = new Date().toISOString();
    const wallet = acc.snapshot.wallet!;
    const balancePence = wallet.balancePence + amountPence;
    this.patch((s) => ({
      ...s,
      wallet: { ...wallet, balancePence, updatedAt: createdAt },
      transactions: [
        {
          id: `tu${this.nextId++}`,
          uid: acc.user.uid,
          amountPence,
          merchantName: 'Top-up from debit card',
          description: 'TOP UP',
          method: 'top_up',
          category: 'transfers',
          categorySource: 'system',
          cashbackPence: 0,
          reference: `TU-${Date.now().toString(36).toUpperCase()}`,
          createdAt,
        },
        ...s.transactions,
      ],
    }));
    const result = { balancePence };
    acc.idempotency.set(idempotencyKey, result);
    return result;
  }

  async moveCashback() {
    const acc = this.requireApproved();
    await wait();
    const wallet = acc.snapshot.wallet!;
    const moved = wallet.cashbackPence;
    if (moved <= 0) return { movedPence: 0, balancePence: wallet.balancePence };
    const createdAt = new Date().toISOString();
    const balancePence = wallet.balancePence + moved;
    this.patch((s) => ({
      ...s,
      wallet: { ...wallet, balancePence, cashbackPence: 0, updatedAt: createdAt },
      transactions: [
        {
          id: `cb${this.nextId++}`,
          uid: acc.user.uid,
          amountPence: moved,
          merchantName: 'Cashback moved to balance',
          description: 'CASHBACK',
          method: 'cashback',
          category: 'income',
          categorySource: 'system',
          cashbackPence: 0,
          reference: `CB-${Date.now().toString(36).toUpperCase()}`,
          createdAt,
        },
        ...s.transactions,
      ],
    }));
    return { movedPence: moved, balancePence };
  }

  // ── Bill splitting ────────────────────────────────────────────────────────
  async saveAllocation(transactionId: string, items: AllocationItem[], expectedVersion: number) {
    const acc = this.current();
    await wait(300);
    const tx = acc.snapshot.transactions.find((t) => t.id === transactionId);
    if (!tx) throw new WalletError('Payment not found.', 'not-found');
    const result = validateAllocation(tx, items);
    if (!result.ok) throw new WalletError(result.error.message, result.error.code, result.error);
    const current = acc.snapshot.allocations.get(transactionId)?.version ?? 0;
    if (current !== expectedVersion)
      throw new WalletError(
        'This split was changed on another device. Refresh and try again.',
        'aborted',
      );
    const allocation: Allocation = {
      transactionId,
      uid: acc.user.uid,
      items: result.items,
      version: current + 1,
      updatedAt: new Date().toISOString(),
    };
    this.patch((s) => ({
      ...s,
      allocations: new Map(s.allocations).set(transactionId, allocation),
    }));
    return { version: allocation.version };
  }

  async resetAllocation(transactionId: string) {
    await wait(200);
    this.patch((s) => {
      const allocations = new Map(s.allocations);
      allocations.delete(transactionId);
      return { ...s, allocations };
    });
  }

  async setOfferActive(offerId: string, active: boolean) {
    this.patch((s) => ({
      ...s,
      offers: s.offers.map((o) => (o.id === offerId ? { ...o, active } : o)),
    }));
  }

  async setBudget(category: Category, limitPence: number | null) {
    if (!(category in CATEGORY_META)) throw new WalletError('Unknown category', 'invalid-argument');
    if (limitPence !== null && (!Number.isInteger(limitPence) || limitPence <= 0)) {
      throw new WalletError('Enter a budget above £0.', 'invalid-argument');
    }
    this.patch((s) => ({
      ...s,
      budgets: [
        ...s.budgets.filter((b) => b.category !== category),
        ...(limitPence ? [{ category, limitPence }] : []),
      ],
    }));
  }

  sampleMerchantCodes() {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    return [
      {
        label: 'Coffee at Bramble & Co. (£4.80)',
        qr: encodeQr({
          type: 'merchant',
          payeeId: 'm_bramble',
          amountPence: 480,
          reference: 'TILL 2',
          expiresAt: exp,
        }),
      },
      {
        label: 'Wellspring Pharmacy (enter amount)',
        qr: encodeQr({
          type: 'merchant',
          payeeId: 'm_wellspring',
          amountPence: null,
          reference: '',
          expiresAt: exp,
        }),
      },
      {
        label: 'Suspicious: gift cards (£950)',
        qr: encodeQr({
          type: 'merchant',
          payeeId: 'm_quickgift',
          amountPence: 95_000,
          reference: 'ORDER 77',
          expiresAt: exp,
        }),
      },
    ];
  }

  // ── internals ─────────────────────────────────────────────────────────────
  private activate(acc: Account) {
    this.session.set(acc.user);
    this.data.set(acc.snapshot);
  }

  private current(): Account {
    const user = this.session.get();
    const acc = user && [...this.accounts.values()].find((a) => a.user.uid === user.uid);
    if (!acc) throw new WalletError('Sign in to continue.', 'unauthenticated');
    return acc;
  }

  private requireApproved(): Account {
    const acc = this.current();
    if (acc.snapshot.profile?.kycStatus !== 'approved') {
      throw new WalletError(
        'Finish verifying your identity to use your wallet.',
        'failed-precondition',
        { reason: 'kyc_required' },
      );
    }
    return acc;
  }

  private patch(fn: (s: WalletSnapshot) => WalletSnapshot) {
    const acc = this.current();
    acc.snapshot = fn(acc.snapshot);
    this.data.set(acc.snapshot);
  }
}
