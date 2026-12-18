import type { Category } from './categories';
import type { Pence } from './money';

export type KycStatus = 'not_started' | 'pending' | 'approved' | 'manual_review' | 'rejected';

export type PaymentMethod =
  | 'qr_payment'
  | 'contactless'
  | 'online_card'
  | 'direct_debit'
  | 'faster_payment'
  | 'top_up'
  | 'cashback';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  kycStatus: KycStatus;
  /** ISO timestamp of account creation. */
  createdAt: string;
  marketingConsent: boolean;
}

export interface Wallet {
  uid: string;
  balancePence: Pence;
  cashbackPence: Pence;
  currency: 'GBP';
  /** Masked: never store full card or account numbers client side. */
  accountLast4: string;
  frozen: boolean;
  updatedAt: string;
}

/**
 * A ledger entry. Transactions are IMMUTABLE once written: only the server
 * (Cloud Functions with the Admin SDK) can create them, and nobody can edit them.
 * Customer re-categorisation lives in separate `Allocation` documents.
 */
export interface Transaction {
  id: string;
  uid: string;
  /** Negative = money out, positive = money in. */
  amountPence: Pence;
  merchantName: string;
  merchantId?: string;
  description: string;
  method: PaymentMethod;
  /** Category assigned at ingestion (by the ML categoriser or the merchant code). */
  category: Category;
  categorySource: 'model' | 'merchant_code' | 'system';
  categoryConfidence?: number;
  cashbackPence: Pence;
  reference: string;
  createdAt: string;
  risk?: RiskAssessment;
}

/** One line of a customer's split of a transaction across budget categories. */
export interface AllocationItem {
  id: string;
  label: string;
  category: Category;
  /** Positive pence; the lines must add up to the absolute transaction amount. */
  amountPence: Pence;
}

/**
 * A customer's personal view of how a transaction should count in their budgets.
 * Stored separately from the transaction, versioned, and validated server-side.
 */
export interface Allocation {
  transactionId: string;
  uid: string;
  items: AllocationItem[];
  version: number;
  updatedAt: string;
}

export type RiskLevel = 'low' | 'medium' | 'high';

export interface RiskAssessment {
  score: number; // 0..1
  level: RiskLevel;
  reasons: string[];
  modelVersion: string;
}

export interface CashbackOffer {
  id: string;
  merchantName: string;
  ratePercent: number;
  detail: string;
  endsAt: string;
  active: boolean;
}

export interface UkAddress {
  line1: string;
  line2?: string;
  town: string;
  postcode: string;
}

export interface KycSubmission {
  legalFirstName: string;
  legalLastName: string;
  dateOfBirth: string; // YYYY-MM-DD
  address: UkAddress;
  documentType: 'passport' | 'driving_licence' | 'brp';
  documentPath: string; // Cloud Storage path, never the image itself
  selfiePath: string;
}
