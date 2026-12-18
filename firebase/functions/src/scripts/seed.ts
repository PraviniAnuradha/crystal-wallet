/**
 * Seeds the local Firebase emulators with a verified, KYC-approved demo customer.
 *
 *   pnpm emulators        # in one terminal
 *   pnpm seed             # in another
 *
 * Sign in with demo@crystalwallet.test / Crystal-Demo-2026
 */
import { buildDemoDataset } from '@crystal/core';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
process.env.GCLOUD_PROJECT ??= 'demo-crystal-wallet';

const { auth, db, paths } = await import('../lib/firebase');

const EMAIL = 'demo@crystalwallet.test';
const PASSWORD = 'Crystal-Demo-2026';

const user = await auth.getUserByEmail(EMAIL).catch(() =>
  auth.createUser({
    email: EMAIL,
    password: PASSWORD,
    emailVerified: true,
    displayName: 'Alex Morgan',
  }),
);
const uid = user.uid;
const demo = buildDemoDataset();

const writer = db.bulkWriter();
writer.set(db.doc(paths.user(uid)), { ...demo.profile, uid, email: EMAIL });
writer.set(db.doc(paths.wallet(uid)), { ...demo.wallet, uid });
writer.set(db.doc(paths.kyc(uid)), {
  status: 'approved',
  provider: 'mock',
  updatedAt: new Date().toISOString(),
});
for (const t of demo.transactions) writer.set(db.doc(paths.transaction(uid, t.id)), { ...t, uid });
for (const a of demo.allocations)
  writer.set(db.doc(paths.allocation(uid, a.transactionId)), { ...a, uid });
for (const o of demo.offers) writer.set(db.collection(paths.offers(uid)).doc(o.id), o);
writer.set(db.doc(paths.merchant('m_bramble')), {
  name: 'Bramble & Co. Coffee',
  category: 'eating_out',
  town: 'Aberdeen',
});
writer.set(db.doc(paths.merchant('m_meadow')), {
  name: 'Meadow Superstore',
  category: 'groceries',
  town: 'Aberdeen',
});
await writer.close();

console.info(
  `Seeded ${demo.transactions.length} transactions for ${EMAIL} (password: ${PASSWORD})`,
);
