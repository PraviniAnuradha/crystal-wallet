import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import type { z } from 'zod';
import { db, paths } from './firebase';

export interface Caller {
  uid: string;
  email: string;
}

/** Signed in with a verified email address. */
export function requireUser(request: CallableRequest): Caller {
  const token = request.auth?.token;
  if (!request.auth || !token) throw new HttpsError('unauthenticated', 'Sign in to continue.');
  if (!token.email_verified) throw new HttpsError('permission-denied', 'Verify your email address first.');
  return { uid: request.auth.uid, email: token.email ?? '' };
}

/**
 * Re-authenticated recently. Used for money movement as part of Strong Customer
 * Authentication: the client must have unlocked with biometrics or passcode and
 * refreshed its ID token within the window.
 */
export function requireRecentAuth(request: CallableRequest, maxAgeSeconds = 15 * 60): void {
  const authTime = request.auth?.token.auth_time;
  if (!authTime || Date.now() / 1000 - authTime > maxAgeSeconds) {
    throw new HttpsError('unauthenticated', 'For your security, please sign in again.', { reason: 'stale_auth' });
  }
}

/** Identity checks passed. Read from the server, never trusted from the client. */
export async function requireKycApproved(uid: string): Promise<void> {
  const snap = await db.doc(paths.user(uid)).get();
  if (snap.get('kycStatus') !== 'approved') {
    throw new HttpsError('failed-precondition', 'Finish verifying your identity to use your wallet.', {
      reason: 'kyc_required',
    });
  }
}

export function parse<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new HttpsError('invalid-argument', issue?.message ?? 'Invalid request', {
      field: issue?.path.join('.'),
    });
  }
  return result.data;
}
