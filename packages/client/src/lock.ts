import {
  checkPasscodeStrength,
  LOCK_POLICY,
  recordAttempt,
  shouldAutoLock,
  timingSafeEqual,
  type LockState,
} from '@crystal/core';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

/**
 * Device key-value storage. Web: localStorage (only salted hashes and flags are
 * stored, never the passcode). Mobile: expo-secure-store (iOS Keychain / Android
 * Keystore), which is also protected by the OS.
 */
export interface SecureStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** Platform biometric prompt: Face ID / Touch ID / fingerprint / Windows Hello. */
export interface BiometricAuthenticator {
  isAvailable(): Promise<boolean>;
  /** Registers this device (web: creates a WebAuthn credential). */
  enrol(userLabel: string): Promise<boolean>;
  authenticate(reason: string): Promise<boolean>;
  label: string;
}

const KEY = (uid: string, name: string) => `crystal.lock.${uid}.${name}`;
/** Default PBKDF2 work factor. Stored next to each hash so it can be raised later. */
const DEFAULT_ITERATIONS = 150_000;

export type UnlockResult =
  | { kind: 'unlocked' }
  | { kind: 'retry'; attemptsLeft: number; waitMs: number }
  | { kind: 'wait'; waitMs: number }
  | { kind: 'signed_out' };

/**
 * App lock for a signed-in session: passcode (PBKDF2-SHA256, salted, per user) with
 * optional biometrics, lockout and auto-lock. See LOCK_POLICY in @crystal/core.
 */
export class AppLockService {
  private lastActive = Date.now();

  constructor(
    private readonly storage: SecureStorage,
    private readonly biometrics: BiometricAuthenticator | null,
    private readonly now: () => number = Date.now,
    /** Mobile uses fewer rounds (pure-JS PBKDF2 on Hermes); its store is hardware-backed. */
    private readonly iterations = DEFAULT_ITERATIONS,
  ) {}

  async hasPasscode(uid: string): Promise<boolean> {
    return (await this.storage.get(KEY(uid, 'hash'))) !== null;
  }

  async setPasscode(uid: string, passcode: string): Promise<void> {
    const problem = checkPasscodeStrength(passcode);
    if (problem) throw new Error(problem);
    const salt = new Uint8Array(16);
    globalThis.crypto.getRandomValues(salt);
    const hash = await this.derive(passcode, salt, uid, this.iterations);
    await this.storage.set(KEY(uid, 'iter'), String(this.iterations));
    await this.storage.set(KEY(uid, 'salt'), bytesToHex(salt));
    await this.storage.set(KEY(uid, 'hash'), hash);
    await this.saveState(uid, { failedAttempts: 0, retryAfter: 0 });
  }

  async unlockWithPasscode(uid: string, passcode: string): Promise<UnlockResult> {
    const state = await this.loadState(uid);
    const now = this.now();
    if (state.retryAfter > now) return { kind: 'wait', waitMs: state.retryAfter - now };

    const [salt, stored, iter] = await Promise.all(
      ['salt', 'hash', 'iter'].map((k) => this.storage.get(KEY(uid, k))),
    );
    if (!salt || !stored) return { kind: 'signed_out' };
    const rounds = Number(iter) || DEFAULT_ITERATIONS;
    const correct = timingSafeEqual(
      await this.derive(passcode, hexToBytes(salt), uid, rounds),
      stored,
    );

    const outcome = recordAttempt(state, correct, now);
    switch (outcome.kind) {
      case 'unlocked':
        await this.saveState(uid, outcome.state);
        this.touch();
        return { kind: 'unlocked' };
      case 'retry':
        await this.saveState(uid, outcome.state);
        return { kind: 'retry', attemptsLeft: outcome.attemptsLeft, waitMs: outcome.waitMs };
      case 'signed_out':
        await this.clear(uid); // too many failures: wipe local lock, force full sign-in
        return { kind: 'signed_out' };
    }
  }

  async biometricsAvailable(): Promise<boolean> {
    return (await this.biometrics?.isAvailable()) ?? false;
  }

  biometricLabel(): string {
    return this.biometrics?.label ?? 'Biometrics';
  }

  async isBiometricEnabled(uid: string): Promise<boolean> {
    return (await this.storage.get(KEY(uid, 'bio'))) === '1';
  }

  async setBiometricEnabled(uid: string, enabled: boolean, userLabel: string): Promise<boolean> {
    if (!enabled) {
      await this.storage.delete(KEY(uid, 'bio'));
      return false;
    }
    if (!this.biometrics || !(await this.biometrics.isAvailable())) return false;
    if (!(await this.biometrics.enrol(userLabel))) return false;
    await this.storage.set(KEY(uid, 'bio'), '1');
    return true;
  }

  async unlockWithBiometrics(uid: string): Promise<boolean> {
    if (!this.biometrics || !(await this.isBiometricEnabled(uid))) return false;
    const ok = await this.biometrics.authenticate('Unlock Crystal Wallet');
    if (ok) {
      await this.saveState(uid, { failedAttempts: 0, retryAfter: 0 });
      this.touch();
    }
    return ok;
  }

  /** Call on user activity. */
  touch(): void {
    this.lastActive = this.now();
  }

  shouldLock(): boolean {
    return shouldAutoLock(this.lastActive, this.now());
  }

  async clear(uid: string): Promise<void> {
    await Promise.all(
      ['salt', 'hash', 'iter', 'bio', 'state'].map((k) => this.storage.delete(KEY(uid, k))),
    );
  }

  private async derive(
    passcode: string,
    salt: Uint8Array,
    uid: string,
    rounds: number,
  ): Promise<string> {
    // The uid is mixed in so the same passcode gives different hashes for different users.
    const pepper = sha256(new TextEncoder().encode(`crystal:${uid}`));
    const material = new Uint8Array([...salt, ...pepper]);
    return bytesToHex(await pbkdf2Async(sha256, passcode, material, { c: rounds, dkLen: 32 }));
  }

  private async loadState(uid: string): Promise<LockState> {
    const raw = await this.storage.get(KEY(uid, 'state'));
    try {
      return raw ? (JSON.parse(raw) as LockState) : { failedAttempts: 0, retryAfter: 0 };
    } catch {
      return { failedAttempts: LOCK_POLICY.maxAttempts - 1, retryAfter: 0 }; // tampered: be strict
    }
  }

  private saveState(uid: string, state: LockState): Promise<void> {
    return this.storage.set(KEY(uid, 'state'), JSON.stringify(state));
  }
}

/** In-memory storage for tests. */
export class MemoryStorage implements SecureStorage {
  private map = new Map<string, string>();
  async get(k: string) {
    return this.map.get(k) ?? null;
  }
  async set(k: string, v: string) {
    this.map.set(k, v);
  }
  async delete(k: string) {
    this.map.delete(k);
  }
}
