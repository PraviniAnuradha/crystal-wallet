/**
 * App lock policy (passcode + biometrics), shared by web and mobile.
 *
 * The app lock protects an ALREADY signed-in session on a device. It is a second
 * barrier on top of Firebase Auth, matching UK banking-app norms:
 *  - lock on launch, when the app goes to the background, and after 5 minutes idle;
 *  - unlock with biometrics (Face ID / fingerprint / Windows Hello) or a 6-digit passcode;
 *  - after 3 wrong passcodes, a growing delay; after 5, sign out completely and
 *    require full sign-in again (the local passcode is wiped).
 *
 * Payments above the SCA threshold also re-check the user at the moment of paying.
 */
export const LOCK_POLICY = {
  passcodeLength: 6,
  autoLockAfterMs: 5 * 60 * 1000,
  maxAttempts: 5,
  delayAfterAttempt: { 3: 30_000, 4: 120_000 } as Record<number, number>,
  /** Above this amount, re-authenticate at payment time (SCA dynamic linking). */
  scaThresholdPence: 3000,
} as const;

export type PasscodeProblem = 'length' | 'digits' | 'repeated' | 'sequence' | 'common';

const COMMON = new Set(['123123', '121212', '112233', '654321', '696969', '159753', '111222']);

export function checkPasscodeStrength(code: string): PasscodeProblem | null {
  if (code.length !== LOCK_POLICY.passcodeLength) return 'length';
  if (!/^\d+$/.test(code)) return 'digits';
  if (/^(\d)\1+$/.test(code)) return 'repeated';
  const digits = [...code].map(Number);
  const steps = digits.slice(1).map((d, i) => d - (digits[i] as number));
  if (steps.every((s) => s === 1) || steps.every((s) => s === -1)) return 'sequence';
  if (COMMON.has(code)) return 'common';
  return null;
}

export const PASSCODE_MESSAGES: Record<PasscodeProblem, string> = {
  length: 'Your passcode must be 6 digits.',
  digits: 'Use numbers only.',
  repeated: 'Avoid using the same digit six times.',
  sequence: 'Avoid sequences such as 123456.',
  common: 'That passcode is too easy to guess. Choose another.',
};

export interface LockState {
  failedAttempts: number;
  /** Epoch ms before which no attempt is allowed. */
  retryAfter: number;
}

export type AttemptOutcome =
  | { kind: 'unlocked'; state: LockState }
  | { kind: 'retry'; state: LockState; attemptsLeft: number; waitMs: number }
  | { kind: 'signed_out' };

export function recordAttempt(state: LockState, correct: boolean, now: number): AttemptOutcome {
  if (correct) return { kind: 'unlocked', state: { failedAttempts: 0, retryAfter: 0 } };
  const failedAttempts = state.failedAttempts + 1;
  if (failedAttempts >= LOCK_POLICY.maxAttempts) return { kind: 'signed_out' };
  const waitMs = LOCK_POLICY.delayAfterAttempt[failedAttempts] ?? 0;
  return {
    kind: 'retry',
    state: { failedAttempts, retryAfter: now + waitMs },
    attemptsLeft: LOCK_POLICY.maxAttempts - failedAttempts,
    waitMs,
  };
}

export function shouldAutoLock(lastActiveAt: number, now: number): boolean {
  return now - lastActiveAt >= LOCK_POLICY.autoLockAfterMs;
}

/** Constant-time comparison for equal-length hex/base64 strings. */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
