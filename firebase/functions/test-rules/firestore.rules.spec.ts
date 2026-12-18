/**
 * Firestore security-rules tests. Run against the emulator:
 *   pnpm --filter @crystal/functions test:rules
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;

const alice = () => env.authenticatedContext('alice', { email_verified: true }).firestore();
const unverified = () => env.authenticatedContext('alice', { email_verified: false }).firestore();
const mallory = () => env.authenticatedContext('mallory', { email_verified: true }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-crystal-wallet',
    firestore: { rules: readFileSync(resolve(__dirname, '../../firestore.rules'), 'utf8') },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/alice'), {
      uid: 'alice',
      displayName: 'Alice',
      marketingConsent: false,
      kycStatus: 'not_started',
    });
    await setDoc(doc(db, 'wallets/alice'), { balancePence: 10_000, cashbackPence: 0 });
    await setDoc(doc(db, 'users/alice/transactions/t1'), {
      amountPence: -8430,
      category: 'groceries',
    });
    await setDoc(doc(db, 'users/alice/allocations/t1'), { items: [], version: 1 });
    await setDoc(doc(db, 'users/alice/offers/o1'), {
      merchantName: 'Meadow',
      ratePercent: 2,
      active: false,
    });
  });
});

describe('money is server-only', () => {
  it('lets the owner read their wallet and transactions', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'wallets/alice')));
    await assertSucceeds(getDoc(doc(alice(), 'users/alice/transactions/t1')));
  });

  it('never lets a client change a balance', async () => {
    await assertFails(updateDoc(doc(alice(), 'wallets/alice'), { balancePence: 99_999_999 }));
  });

  it('keeps transactions immutable, even for their owner', async () => {
    await assertFails(
      updateDoc(doc(alice(), 'users/alice/transactions/t1'), { category: 'health' }),
    );
    await assertFails(deleteDoc(doc(alice(), 'users/alice/transactions/t1')));
    await assertFails(setDoc(doc(alice(), 'users/alice/transactions/t2'), { amountPence: 100 }));
  });

  it('only allows bill splits through the validated Cloud Function', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'users/alice/allocations/t1')));
    await assertFails(
      setDoc(doc(alice(), 'users/alice/allocations/t1'), { items: [], version: 2 }),
    );
  });
});

describe('isolation between customers', () => {
  it('blocks reading another customer’s data', async () => {
    await assertFails(getDoc(doc(mallory(), 'wallets/alice')));
    await assertFails(getDoc(doc(mallory(), 'users/alice/transactions/t1')));
    await assertFails(getDoc(doc(mallory(), 'users/alice')));
  });

  it('blocks signed-out and unverified users', async () => {
    await assertFails(getDoc(doc(anon(), 'wallets/alice')));
    await assertFails(getDoc(doc(unverified(), 'users/alice/transactions/t1')));
  });
});

describe('client-editable fields are allow-listed', () => {
  it('allows editing display name and marketing consent only', async () => {
    await assertSucceeds(
      updateDoc(doc(alice(), 'users/alice'), { displayName: 'Ali', marketingConsent: true }),
    );
    // A customer must never be able to approve their own identity check.
    await assertFails(updateDoc(doc(alice(), 'users/alice'), { kycStatus: 'approved' }));
  });

  it('allows toggling an offer but not changing its rate', async () => {
    await assertSucceeds(updateDoc(doc(alice(), 'users/alice/offers/o1'), { active: true }));
    await assertFails(updateDoc(doc(alice(), 'users/alice/offers/o1'), { ratePercent: 50 }));
  });

  it('validates budgets', async () => {
    const ref = doc(alice(), 'users/alice/budgets/groceries');
    await assertSucceeds(
      setDoc(ref, { category: 'groceries', limitPence: 30_000, updatedAt: serverTimestamp() }),
    );
    await assertFails(
      setDoc(ref, { category: 'groceries', limitPence: -1, updatedAt: serverTimestamp() }),
    );
    await assertFails(
      setDoc(ref, { category: 'groceries', limitPence: 12.5, updatedAt: serverTimestamp() }),
    );
    await assertFails(
      setDoc(doc(alice(), 'users/alice/budgets/income'), {
        category: 'income',
        limitPence: 1,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('hides the audit trail from everyone', async () => {
    await assertFails(getDoc(doc(alice(), 'users/alice/audit/x')));
  });
});
