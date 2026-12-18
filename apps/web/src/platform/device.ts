import type { BiometricAuthenticator, SecureStorage } from '@crystal/client';

/** localStorage wrapper. Only salted hashes and flags are stored, never a passcode. */
export const webStorage: SecureStorage = {
  async get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private mode: lock falls back to sign-in */
    }
  },
  async delete(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

const CRED_KEY = 'crystal.webauthn.credentialId';
const toB64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const challenge = () => crypto.getRandomValues(new Uint8Array(32));

/**
 * Biometric unlock on the web with WebAuthn platform authenticators
 * (Windows Hello, Touch ID, Android fingerprint). `userVerification: 'required'`
 * means the OS checks the person's face, fingerprint or device PIN.
 *
 * This is a LOCAL unlock gate for an existing session. Account access is still
 * protected by Firebase Auth tokens checked on the server.
 */
export const webBiometrics: BiometricAuthenticator = {
  label: 'Windows Hello, Touch ID or fingerprint',
  async isAvailable() {
    return (
      typeof PublicKeyCredential !== 'undefined' &&
      (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(() => false))
    );
  },
  async enrol(userLabel) {
    try {
      const cred = (await navigator.credentials.create({
        publicKey: {
          challenge: challenge(),
          rp: { name: 'Crystal Wallet' },
          user: {
            id: crypto.getRandomValues(new Uint8Array(16)),
            name: userLabel,
            displayName: userLabel,
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required',
            residentKey: 'discouraged',
          },
          timeout: 60_000,
          attestation: 'none',
        },
      })) as PublicKeyCredential | null;
      if (!cred) return false;
      localStorage.setItem(CRED_KEY, toB64(cred.rawId));
      return true;
    } catch {
      return false;
    }
  },
  async authenticate() {
    const id = localStorage.getItem(CRED_KEY);
    if (!id) return false;
    try {
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge: challenge(),
          allowCredentials: [{ type: 'public-key', id: fromB64(id) }],
          userVerification: 'required',
          timeout: 60_000,
        },
      });
      return assertion !== null;
    } catch {
      return false;
    }
  },
};
