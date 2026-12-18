import { buildDemoDataset } from '@crystal/core';
import { FieldValue } from 'firebase-admin/firestore';
import * as functionsV1 from 'firebase-functions/v1';
import { audit } from '../lib/audit';
import { db, paths, REGION } from '../lib/firebase';

/**
 * Runs when a Firebase Auth account is created. Sets up the profile, an empty
 * wallet and the KYC status. The wallet stays unusable until KYC is approved.
 */
export const onAccountCreated = functionsV1
  .region(REGION)
  .auth.user()
  .onCreate(async (user) => {
    const batch = db.batch();
    const now = new Date().toISOString();

    batch.create(db.doc(paths.user(user.uid)), {
      uid: user.uid,
      email: user.email ?? '',
      displayName: user.displayName ?? '',
      kycStatus: 'not_started',
      marketingConsent: false,
      createdAt: now,
    });
    batch.create(db.doc(paths.wallet(user.uid)), {
      uid: user.uid,
      balancePence: 0,
      cashbackPence: 0,
      currency: 'GBP',
      accountLast4: String(Math.floor(1000 + Math.random() * 9000)),
      frozen: false,
      updatedAt: FieldValue.serverTimestamp(),
    });
    batch.create(db.doc(paths.kyc(user.uid)), { status: 'not_started', updatedAt: now });

    // Starter cashback offers (inactive until the customer opts in).
    for (const offer of buildDemoDataset().offers) {
      batch.create(db.collection(paths.offers(user.uid)).doc(offer.id), {
        ...offer,
        active: false,
      });
    }

    await batch.commit();
    audit(user.uid, 'account.created', {
      provider: user.providerData[0]?.providerId ?? 'password',
    });
  });
