/**
 * Crystal Wallet Cloud Functions (2nd gen, europe-west2 / London).
 *
 * Callable functions require a signed-in user with a verified email and, in
 * production, a valid App Check token (Play Integrity / App Attest / reCAPTCHA
 * Enterprise), so only genuine Crystal apps can call them.
 */
import { setGlobalOptions } from 'firebase-functions/v2';
import { REGION } from './lib/firebase';

setGlobalOptions({ region: REGION, maxInstances: 20, memory: '256MiB', timeoutSeconds: 30 });

export { onAccountCreated } from './handlers/account';
export { submitKyc } from './handlers/kyc';
export { payByQr, createPaymentRequest, topUp, moveCashback } from './handlers/payments';
export { saveAllocation, resetAllocation } from './handlers/allocations';
export { cardWebhook } from './handlers/cardWebhook';
