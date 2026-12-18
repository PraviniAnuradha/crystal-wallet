import { FieldValue, type Transaction as FsTransaction } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/v2';
import { db, paths } from './firebase';

export type AuditAction =
  | 'account.created'
  | 'kyc.submitted'
  | 'kyc.decided'
  | 'payment.qr'
  | 'payment.blocked'
  | 'wallet.top_up'
  | 'cashback.moved'
  | 'allocation.saved'
  | 'allocation.reset'
  | 'card.ingested';

/**
 * Append-only audit trail (server-only, never readable by clients).
 * Records WHO did WHAT and WHEN, with a small detail object. Never logs secrets,
 * full card numbers or ID document contents.
 */
export function audit(
  uid: string,
  action: AuditAction,
  detail: Record<string, unknown>,
  tx?: FsTransaction,
): void {
  const ref = db.collection(paths.audit(uid)).doc();
  const entry = { action, detail, at: FieldValue.serverTimestamp() };
  if (tx) tx.create(ref, entry);
  else void ref.create(entry);
  logger.info(action, { uid, ...detail });
}
