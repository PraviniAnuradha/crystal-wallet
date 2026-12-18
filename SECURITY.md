# Security

Crystal Wallet is a portfolio project, not a regulated payment service. Please report any
security issue privately through GitHub's "Report a vulnerability" button, not in a public issue.

## Security model

| Threat                                             | Control                                                                                                                                    | Where                                                |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| A modified app changes a balance or a ledger entry | Clients can never write wallets, transactions or allocations; only Cloud Functions (Admin SDK) can                                         | `firebase/firestore.rules` and rules tests           |
| One customer reads another's data                  | Every path is scoped to `request.auth.uid`; deny by default                                                                                | `firestore.rules`, `storage.rules`                   |
| Fake or replayed calls from scripts                | Firebase App Check (Play Integrity, App Attest, reCAPTCHA Enterprise) enforced on all callables                                            | `firebase/functions/src/handlers/*`                  |
| Double payments on retry or a flaky network        | Client-generated idempotency key, checked in the same Firestore transaction as the debit                                                   | `payments.ts`                                        |
| Tampered QR code (amount or payee)                 | CRC-16 detects damage; the payee and amount are always re-read from server records; codes expire                                           | `packages/core/src/qr.ts`, `payments.ts`             |
| Bill-split abuse (inventing spend, moving money)   | Splits are separate documents; the server checks lines add up exactly; versioned with optimistic concurrency; audit trail                  | `allocations.ts`                                     |
| Stolen unlocked phone or open laptop               | App lock: 6-digit passcode (salted PBKDF2-SHA256), biometrics, auto-lock after 5 minutes idle or on leaving the app, wipe after 5 failures | `packages/client/src/lock.ts`                        |
| Larger payments by someone else holding the phone  | Strong Customer Authentication: biometric or passcode re-check plus a fresh ID token for payments over £30                                 | `LOCK_POLICY.scaThresholdPence`, `requireRecentAuth` |
| Authorised push payment (APP) scams                | Real-time risk score with plain-English reasons; high-risk payments need explicit confirmation, and "Cancel" is the primary action         | `packages/core/src/fraud.ts`, `Pay.tsx`              |
| Account enumeration                                | Identical messages for wrong email or wrong password, and for password reset                                                               | `authErrorMessage`, `ForgotPassword.tsx`             |
| Weak passwords                                     | NCSC guidance: 12+ characters, common words blocked, no forced rotation                                                                    | `packages/core/src/auth.ts`                          |
| Forged card-processor webhooks                     | HMAC-SHA256 signature, 5-minute replay window, constant-time compare, event-id deduplication                                               | `lib/signature.ts`, `cardWebhook.ts`                 |
| KYC document leakage                               | Uploads are write-once and unreadable from any client; only the server-side KYC function reads them                                        | `storage.rules`                                      |
| XSS and clickjacking on web                        | Strict Content-Security-Policy, `frame-ancestors 'none'`, HSTS, `nosniff`                                                                  | `firebase/firebase.json`                             |

## Data protection (UK GDPR)

- **Data residency:** Firestore, Functions and Storage run in `europe-west2` (London).
- **Minimisation:** analytics exports pseudonymise `uid` with a salted hash. Names, emails and KYC
  data are never exported to BigQuery.
- **Retention:** KYC identity records are kept for 5 years, as required by the Money Laundering
  Regulations 2017 (`retainUntil`).
- **Secrets:** stored in Google Secret Manager (`defineSecret`), never in the repository.
  `.env` files are git-ignored.

## Known limitations of this demo

- The mobile app stores the passcode hash with fewer PBKDF2 rounds (60k) than the web app (150k),
  because PBKDF2 runs in pure JavaScript on Hermes; the hash is also protected by the iOS Keychain
  or Android Keystore. A production build would use a native PBKDF2 or Argon2 module.
- The web biometric unlock uses WebAuthn as a local gate only; it is not a server-verified passkey.
- The KYC provider is a sandbox mock. Swapping in a real provider only needs the `KycProvider`
  interface implemented.
