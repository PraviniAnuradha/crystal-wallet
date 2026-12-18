import type { RiskAssessment, RiskLevel, Transaction } from './types';

/**
 * Real-time fraud / anomaly scoring.
 *
 * Online scoring uses explainable features so a customer (and an FCA Consumer Duty
 * review) can see WHY a payment was flagged. The offline Isolation Forest in
 * `ml/src/crystal_ml/anomaly.py` is trained on the same features and is used to tune
 * the weights and thresholds below.
 */
export const FRAUD_MODEL_VERSION = 'robust-z-1.2.0';

export interface FraudFeatures {
  /** Robust z-score of the amount vs the customer's history (median/MAD). */
  amountZ: number;
  isNewMerchant: boolean;
  /** Local hour 0–23 (Europe/London). */
  hour: number;
  /** Payments in the last 10 minutes, including this one. */
  velocity10m: number;
  /** Share of the available balance this payment uses (0..1). */
  balanceShare: number;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}

/** Median absolute deviation, scaled to be comparable with a standard deviation. */
export function mad(values: readonly number[]): number {
  const m = median(values);
  return 1.4826 * median(values.map((v) => Math.abs(v - m)));
}

export function londonHour(iso: string): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/London',
  }).format(new Date(iso));
  return Number(hour);
}

export function extractFeatures(
  tx: Pick<Transaction, 'amountPence' | 'merchantName' | 'createdAt'>,
  history: readonly Pick<Transaction, 'amountPence' | 'merchantName' | 'createdAt'>[],
  balanceBeforePence: number,
): FraudFeatures {
  const spend = history.filter((h) => h.amountPence < 0).map((h) => -h.amountPence);
  const amount = Math.abs(tx.amountPence);
  const spread = Math.max(mad(spend), 500); // floor of £5 avoids divide-by-tiny for new users
  const amountZ = spend.length >= 5 ? (amount - median(spend)) / spread : 0;
  const now = new Date(tx.createdAt).getTime();
  const velocity10m =
    1 +
    history.filter(
      (h) =>
        h.amountPence < 0 &&
        now - new Date(h.createdAt).getTime() <= 600_000 &&
        now >= new Date(h.createdAt).getTime(),
    ).length;
  const merchant = tx.merchantName.trim().toLowerCase();

  return {
    amountZ,
    isNewMerchant: !history.some((h) => h.merchantName.trim().toLowerCase() === merchant),
    hour: londonHour(tx.createdAt),
    velocity10m,
    balanceShare: balanceBeforePence > 0 ? Math.min(1, amount / balanceBeforePence) : 1,
  };
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export function scoreRisk(f: FraudFeatures): RiskAssessment {
  const reasons: string[] = [];
  let logit = -4;

  if (f.amountZ > 3) {
    logit += Math.min(f.amountZ, 12) * 0.45;
    reasons.push('Much larger than your usual payments');
  }
  if (f.isNewMerchant) {
    logit += 0.9;
    reasons.push('First payment to this merchant');
  }
  if (f.hour >= 1 && f.hour <= 5) {
    logit += 1.1;
    reasons.push('Made between 1am and 5am');
  }
  if (f.velocity10m >= 4) {
    logit += 0.7 * (f.velocity10m - 3);
    reasons.push('Several payments in quick succession');
  }
  if (f.balanceShare >= 0.8) {
    logit += 1.2;
    reasons.push('Uses most of your available balance');
  }

  const score = Number(sigmoid(logit).toFixed(3));
  const level: RiskLevel = score >= 0.7 ? 'high' : score >= 0.35 ? 'medium' : 'low';
  return {
    score,
    level,
    reasons: level === 'low' ? [] : reasons,
    modelVersion: FRAUD_MODEL_VERSION,
  };
}
