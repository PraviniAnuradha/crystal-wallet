import { kycSubmissionSchema, type KycSubmission } from '@crystal/core';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { audit } from '../lib/audit';
import { db, isEmulator, paths, REGION, storage } from '../lib/firebase';
import { parse, requireUser } from '../lib/guards';
import { getKycProvider } from '../kyc/provider';

/**
 * Submit identity details for verification.
 *
 * - Validates everything server-side with the same schema the apps use.
 * - Checks the uploaded ID and selfie really exist under the caller's own folder.
 * - Stores only the decision, the provider reference and the check outcomes. The
 *   full date of birth and address go into a server-only document, and images stay
 *   in locked-down Storage.
 */
export const submitKyc = onCall(
  { region: REGION, enforceAppCheck: !isEmulator },
  async (request) => {
    const { uid } = requireUser(request);
    const submission: KycSubmission = parse(kycSubmissionSchema(), request.data);

    for (const path of [submission.documentPath, submission.selfiePath]) {
      if (!path.startsWith(`kyc/${uid}/`))
        throw new HttpsError('permission-denied', 'Invalid upload.');
      const [exists] = await storage.bucket().file(path).exists();
      if (!exists && !isEmulator)
        throw new HttpsError('failed-precondition', 'Upload your photos again.');
    }

    const userRef = db.doc(paths.user(uid));
    const current = (await userRef.get()).get('kycStatus');
    if (current === 'approved') return { status: 'approved' };
    if (current === 'pending')
      throw new HttpsError('already-exists', 'Your check is already in progress.');

    await userRef.update({ kycStatus: 'pending' });
    audit(uid, 'kyc.submitted', { documentType: submission.documentType });

    const provider = getKycProvider();
    const result = await provider.verify(uid, submission);
    const now = new Date().toISOString();

    const batch = db.batch();
    batch.update(userRef, {
      kycStatus: result.decision,
      displayName: `${submission.legalFirstName} ${submission.legalLastName}`,
    });
    batch.set(db.doc(paths.kyc(uid)), {
      status: result.decision,
      provider: provider.name,
      providerReference: result.providerReference,
      checks: result.checks,
      reasons: result.reasons,
      updatedAt: now,
    });
    // Personal data needed for regulatory record-keeping, readable by no client.
    batch.set(db.doc(`${paths.audit(uid)}/kyc-identity`), {
      legalFirstName: submission.legalFirstName,
      legalLastName: submission.legalLastName,
      dateOfBirth: submission.dateOfBirth,
      address: submission.address,
      documentType: submission.documentType,
      retainUntil: new Date(Date.now() + 5 * 365 * 24 * 3600 * 1000).toISOString(), // MLR 2017: 5 years
      createdAt: now,
    });
    await batch.commit();
    audit(uid, 'kyc.decided', { decision: result.decision, provider: provider.name });

    return { status: result.decision, reasons: result.reasons };
  },
);
