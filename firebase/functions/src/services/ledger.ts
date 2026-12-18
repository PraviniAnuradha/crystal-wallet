import {
  CATEGORY_META,
  extractFeatures,
  percentOf,
  predictCategory,
  scoreRisk,
  type CashbackOffer,
  type CategoriserModel,
  type Category,
  type PaymentMethod,
  type RiskAssessment,
  type Transaction,
} from '@crystal/core';
import modelJson from '@crystal/core/model/categoriser.json';

const model = modelJson as unknown as CategoriserModel;

/** Base cashback on QR payments, before merchant offers. */
export const BASE_QR_CASHBACK_PERCENT = 1;

/** Cashback rate: the best active merchant offer, otherwise the base rate for QR payments. */
export function cashbackRate(
  merchantName: string,
  method: PaymentMethod,
  offers: readonly CashbackOffer[],
): number {
  const offer = offers.find(
    (o) =>
      o.active &&
      o.merchantName.toLowerCase() === merchantName.toLowerCase() &&
      new Date(o.endsAt) >= new Date(),
  );
  if (offer) return offer.ratePercent;
  return method === 'qr_payment' ? BASE_QR_CASHBACK_PERCENT : 0;
}

export interface Categorisation {
  category: Category;
  categorySource: Transaction['categorySource'];
  categoryConfidence?: number;
}

/** A merchant's own category code wins; otherwise the ML model decides. */
export function categorise(
  merchantName: string,
  description: string,
  merchantCategory?: string,
): Categorisation {
  if (merchantCategory && merchantCategory in CATEGORY_META) {
    return { category: merchantCategory as Category, categorySource: 'merchant_code' };
  }
  const p = predictCategory(model, merchantName, description);
  return {
    category: p.category,
    categorySource: 'model',
    categoryConfidence: Number(p.confidence.toFixed(3)),
  };
}

export function assessRisk(
  payment: Pick<Transaction, 'amountPence' | 'merchantName' | 'createdAt'>,
  history: readonly Pick<Transaction, 'amountPence' | 'merchantName' | 'createdAt'>[],
  balanceBeforePence: number,
): RiskAssessment {
  return scoreRisk(extractFeatures(payment, history, balanceBeforePence));
}

export interface NewPayment {
  uid: string;
  id: string;
  amountPence: number; // positive amount being paid
  merchantName: string;
  merchantId?: string;
  merchantCategory?: string;
  description: string;
  method: PaymentMethod;
  reference: string;
  createdAt: string;
  offers: readonly CashbackOffer[];
  risk: RiskAssessment;
}

export function buildPaymentTransaction(p: NewPayment): Transaction {
  if (!Number.isSafeInteger(p.amountPence) || p.amountPence <= 0)
    throw new RangeError('Invalid amount');
  const cat = categorise(p.merchantName, p.description, p.merchantCategory);
  return {
    id: p.id,
    uid: p.uid,
    amountPence: -p.amountPence,
    merchantName: p.merchantName,
    merchantId: p.merchantId,
    description: p.description,
    method: p.method,
    ...cat,
    cashbackPence: percentOf(p.amountPence, cashbackRate(p.merchantName, p.method, p.offers)),
    reference: p.reference,
    createdAt: p.createdAt,
    risk: p.risk,
  };
}

export function makeReference(prefix: string, now = Date.now()): string {
  const random = Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .toUpperCase()
    .padStart(4, '0');
  return `${prefix}-${now.toString(36).toUpperCase()}-${random}`;
}
