import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';

if (getApps().length === 0) initializeApp();

export const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true });

export const auth = getAuth();
export const storage = getStorage();

export const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true';

/** Data residency: everything runs in London. */
export const REGION = 'europe-west2';

export const paths = {
  user: (uid: string) => `users/${uid}`,
  wallet: (uid: string) => `wallets/${uid}`,
  transaction: (uid: string, id: string) => `users/${uid}/transactions/${id}`,
  transactions: (uid: string) => `users/${uid}/transactions`,
  allocation: (uid: string, txId: string) => `users/${uid}/allocations/${txId}`,
  offers: (uid: string) => `users/${uid}/offers`,
  kyc: (uid: string) => `users/${uid}/kyc/status`,
  audit: (uid: string) => `users/${uid}/audit`,
  riskEvents: (uid: string) => `users/${uid}/riskEvents`,
  merchant: (id: string) => `merchants/${id}`,
  idempotency: (uid: string, key: string) => `idempotency/${uid}_${key}`,
};
