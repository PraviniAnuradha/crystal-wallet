import { saveAllocationRequestSchema, validateAllocation, type Transaction } from '@crystal/core';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { z } from 'zod';
import { audit } from '../lib/audit';
import { db, isEmulator, paths, REGION } from '../lib/firebase';
import { parse, requireUser } from '../lib/guards';

/**
 * Save a customer's bill split.
 *
 * The transaction document is only READ here; it is never written. The split is
 * stored in `allocations/{txId}` with a version number, and every change is copied
 * to the audit trail, so support staff can see exactly what the customer did.
 * Optimistic concurrency (`expectedVersion`) stops two devices overwriting each other.
 */
export const saveAllocation = onCall(
  { region: REGION, enforceAppCheck: !isEmulator },
  async (request) => {
    const { uid } = requireUser(request);
    const { transactionId, items, expectedVersion } = parse(
      saveAllocationRequestSchema,
      request.data,
    );

    return db.runTransaction(async (t) => {
      const txSnap = await t.get(db.doc(paths.transaction(uid, transactionId)));
      if (!txSnap.exists) throw new HttpsError('not-found', 'Payment not found.');
      const transaction = txSnap.data() as Transaction;

      const result = validateAllocation(transaction, items);
      if (!result.ok) throw new HttpsError('invalid-argument', result.error.message, result.error);

      const allocRef = db.doc(paths.allocation(uid, transactionId));
      const existing = await t.get(allocRef);
      const currentVersion = (existing.get('version') as number | undefined) ?? 0;
      if (currentVersion !== expectedVersion) {
        throw new HttpsError(
          'aborted',
          'This split was changed on another device. Refresh and try again.',
          {
            currentVersion,
          },
        );
      }

      const version = currentVersion + 1;
      const updatedAt = new Date().toISOString();
      t.set(allocRef, { transactionId, uid, items: result.items, version, updatedAt });
      audit(
        uid,
        'allocation.saved',
        {
          transactionId,
          version,
          lines: result.items.map((i) => ({ category: i.category, amountPence: i.amountPence })),
          previousCategory: transaction.category,
          at: FieldValue.serverTimestamp(),
        },
        t,
      );
      return { version, updatedAt };
    });
  },
);

/** Undo a split: budgets go back to the original category. */
export const resetAllocation = onCall(
  { region: REGION, enforceAppCheck: !isEmulator },
  async (request) => {
    const { uid } = requireUser(request);
    const { transactionId } = parse(
      z.object({ transactionId: z.string().min(1).max(128) }),
      request.data,
    );
    const ref = db.doc(paths.allocation(uid, transactionId));
    await db.runTransaction(async (t) => {
      const snap = await t.get(ref);
      if (!snap.exists) return;
      t.delete(ref);
      audit(uid, 'allocation.reset', { transactionId, version: snap.get('version') }, t);
    });
    return { ok: true };
  },
);
