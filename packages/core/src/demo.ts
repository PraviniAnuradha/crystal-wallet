import type { Category } from './categories';
import type {
  Allocation,
  CashbackOffer,
  PaymentMethod,
  Transaction,
  UserProfile,
  Wallet,
} from './types';

/**
 * Deterministic demo data. Used by:
 *  - the web and mobile apps in "demo mode" (no Firebase project needed), so a
 *    reviewer can run the apps in one command;
 *  - the Firestore seed script for the local emulator.
 * All merchants and people are fictional.
 */
interface MerchantSpec {
  name: string;
  category: Category;
  method: PaymentMethod;
  min: number; // pence
  max: number;
  perMonth: number;
  cashbackPct?: number;
}

const MERCHANTS: MerchantSpec[] = [
  {
    name: 'Meadow Superstore',
    category: 'groceries',
    method: 'contactless',
    min: 2500,
    max: 9500,
    perMonth: 5,
    cashbackPct: 2,
  },
  {
    name: 'Corner Fresh Market',
    category: 'groceries',
    method: 'qr_payment',
    min: 600,
    max: 2400,
    perMonth: 4,
    cashbackPct: 1,
  },
  {
    name: 'Bramble & Co. Coffee',
    category: 'eating_out',
    method: 'qr_payment',
    min: 320,
    max: 650,
    perMonth: 8,
    cashbackPct: 1,
  },
  {
    name: 'The Copper Kettle',
    category: 'eating_out',
    method: 'contactless',
    min: 1800,
    max: 4800,
    perMonth: 2,
    cashbackPct: 5,
  },
  {
    name: 'Northline Rail',
    category: 'transport',
    method: 'online_card',
    min: 1200,
    max: 6400,
    perMonth: 2,
    cashbackPct: 3,
  },
  {
    name: 'Metro Travel',
    category: 'transport',
    method: 'contactless',
    min: 180,
    max: 1400,
    perMonth: 6,
  },
  {
    name: 'Castle Street Books',
    category: 'shopping',
    method: 'contactless',
    min: 900,
    max: 3200,
    perMonth: 1,
    cashbackPct: 5,
  },
  {
    name: 'Thread & Loom',
    category: 'clothing',
    method: 'online_card',
    min: 2200,
    max: 7800,
    perMonth: 1,
  },
  {
    name: 'Wellspring Pharmacy',
    category: 'health',
    method: 'contactless',
    min: 450,
    max: 2200,
    perMonth: 1,
  },
  {
    name: 'Picture House Cinema',
    category: 'entertainment',
    method: 'online_card',
    min: 950,
    max: 2400,
    perMonth: 1,
  },
];

const BILLS: { name: string; category: Category; amount: number; day: number }[] = [
  { name: 'Brightside Energy', category: 'bills', amount: 9600, day: 1 },
  { name: 'Oak & Iron Gym', category: 'bills', amount: 3200, day: 2 },
  { name: 'Lumen Mobile', category: 'bills', amount: 1800, day: 5 },
  { name: 'Streamly', category: 'entertainment', amount: 1099, day: 12 },
];

/** Small seeded PRNG (mulberry32) so demo data is identical on every run. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DemoDataset {
  profile: UserProfile;
  wallet: Wallet;
  transactions: Transaction[];
  allocations: Allocation[];
  offers: CashbackOffer[];
}

export const DEMO_UID = 'demo-user';

export function buildDemoDataset(
  today = new Date('2026-12-18T12:00:00Z'),
  months = 6,
  seed = 42,
): DemoDataset {
  const rand = seededRandom(seed);
  const pick = (min: number, max: number) => Math.round(min + rand() * (max - min));
  const txs: Transaction[] = [];
  let n = 0;
  const push = (
    t: Omit<Transaction, 'id' | 'uid' | 'reference' | 'categorySource'> & {
      categorySource?: Transaction['categorySource'];
    },
  ) => {
    n += 1;
    txs.push({
      id: `tx${String(n).padStart(4, '0')}`,
      uid: DEMO_UID,
      reference: `CW-${String(n).padStart(6, '0')}`,
      categorySource: 'model',
      ...t,
    });
  };

  for (let back = months - 1; back >= 0; back--) {
    const year = today.getUTCFullYear();
    const month = today.getUTCMonth() - back;
    const first = new Date(Date.UTC(year, month, 1));
    const lastDay =
      back === 0 ? today.getUTCDate() : new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const at = (day: number, hour = 9 + Math.floor(rand() * 11)) =>
      new Date(
        Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day, hour, Math.floor(rand() * 60)),
      ).toISOString();

    push({
      amountPence: 215000,
      merchantName: 'Aldwych Studio Ltd',
      description: 'SALARY',
      method: 'faster_payment',
      category: 'income',
      categorySource: 'system',
      cashbackPence: 0,
      createdAt: at(1, 8),
    });

    for (const bill of BILLS) {
      if (bill.day <= lastDay) {
        push({
          amountPence: -bill.amount,
          merchantName: bill.name,
          description: 'DIRECT DEBIT',
          method: 'direct_debit',
          category: bill.category,
          categorySource: 'merchant_code',
          cashbackPence: 0,
          createdAt: at(bill.day, 6),
        });
      }
    }

    for (const m of MERCHANTS) {
      const count = Math.max(0, Math.round(m.perMonth * (lastDay / 30) * (0.7 + rand() * 0.6)));
      for (let i = 0; i < count; i++) {
        const amount = pick(m.min, m.max);
        push({
          amountPence: -amount,
          merchantName: m.name,
          description: m.method === 'qr_payment' ? 'QR PAYMENT' : 'CARD PAYMENT',
          method: m.method,
          category: m.category,
          categoryConfidence: 0.9 + rand() * 0.09,
          cashbackPence: m.cashbackPct ? Math.round((amount * m.cashbackPct) / 100) : 0,
          createdAt: at(1 + Math.floor(rand() * lastDay)),
        });
      }
    }

    if (rand() > 0.4) {
      push({
        amountPence: 4000,
        merchantName: 'Imogen Hartley',
        description: 'DINNER SPLIT',
        method: 'faster_payment',
        category: 'transfers',
        categorySource: 'system',
        cashbackPence: 0,
        createdAt: at(1 + Math.floor(rand() * lastDay)),
      });
    }
  }

  // The mixed-basket example used to demonstrate bill splitting.
  push({
    amountPence: -8430,
    merchantName: 'Meadow Superstore',
    description: 'CARD PAYMENT',
    method: 'contactless',
    category: 'groceries',
    categoryConfidence: 0.97,
    cashbackPence: 169,
    createdAt: new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        Math.max(1, today.getUTCDate() - 1),
        17,
        42,
      ),
    ).toISOString(),
  });

  txs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const mixed = txs.find((t) => t.amountPence === -8430);
  const allocations: Allocation[] = [];
  const older = txs.find(
    (t) => t.merchantName === 'Meadow Superstore' && t !== mixed && t.amountPence <= -4000,
  );
  if (older) {
    const total = -older.amountPence;
    const clothing = Math.round(total * 0.35);
    const health = Math.round(total * 0.1);
    allocations.push({
      transactionId: older.id,
      uid: DEMO_UID,
      version: 1,
      updatedAt: older.createdAt,
      items: [
        {
          id: 'line-1',
          label: 'Weekly food shop',
          category: 'groceries',
          amountPence: total - clothing - health,
        },
        { id: 'line-2', label: 'School jumper', category: 'clothing', amountPence: clothing },
        { id: 'line-3', label: 'Paracetamol & plasters', category: 'health', amountPence: health },
      ],
    });
  }

  const income = txs.reduce((s, t) => s + (t.amountPence > 0 ? t.amountPence : 0), 0);
  const out = txs.reduce((s, t) => s + (t.amountPence < 0 ? -t.amountPence : 0), 0);
  const cashback = txs
    .filter((t) => t.createdAt.startsWith(today.toISOString().slice(0, 7)))
    .reduce((s, t) => s + t.cashbackPence, 0);

  return {
    profile: {
      uid: DEMO_UID,
      email: 'alex.morgan@example.co.uk',
      displayName: 'Alex Morgan',
      kycStatus: 'approved',
      createdAt: '2026-06-01T09:00:00.000Z',
      marketingConsent: false,
    },
    wallet: {
      uid: DEMO_UID,
      balancePence: Math.max(25_000, 120_000 + income - out),
      cashbackPence: cashback,
      currency: 'GBP',
      accountLast4: '4821',
      frozen: false,
      updatedAt: today.toISOString(),
    },
    transactions: txs,
    allocations,
    offers: [
      {
        id: 'o1',
        merchantName: 'Meadow Superstore',
        ratePercent: 2,
        detail: 'On every in-store shop',
        endsAt: '2027-01-31',
        active: true,
      },
      {
        id: 'o2',
        merchantName: 'Northline Rail',
        ratePercent: 3,
        detail: 'On advance tickets',
        endsAt: '2027-02-28',
        active: true,
      },
      {
        id: 'o3',
        merchantName: 'Castle Street Books',
        ratePercent: 5,
        detail: 'On books and stationery',
        endsAt: '2027-01-15',
        active: true,
      },
      {
        id: 'o4',
        merchantName: 'The Copper Kettle',
        ratePercent: 5,
        detail: 'On eating in and takeaway',
        endsAt: '2027-01-31',
        active: false,
      },
      {
        id: 'o5',
        merchantName: 'Thread & Loom',
        ratePercent: 4,
        detail: 'On full-price clothing',
        endsAt: '2027-03-01',
        active: false,
      },
      {
        id: 'o6',
        merchantName: 'Lumen Mobile',
        ratePercent: 6,
        detail: 'On your next three bills',
        endsAt: '2027-03-31',
        active: false,
      },
    ],
  };
}
