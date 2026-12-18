# Crystal Wallet

[![CI](https://github.com/PraviniAnuradha/crystal-wallet/actions/workflows/ci.yml/badge.svg)](https://github.com/PraviniAnuradha/crystal-wallet/actions/workflows/ci.yml)

A UK digital wallet with a **React web app**, a **React Native (Expo) mobile app** and a
**Firebase** back end. It adds **machine learning** for transaction categorisation, fraud
detection and spending forecasts, plus a **BigQuery data pipeline** that learns from customers' own
corrections.

**[▶ Live demo](https://pravinianuradha.github.io/crystal-wallet/)**: select “Fill in demo details”, then choose any 6-digit passcode.

> Portfolio project by Pravini Fernando. Not a regulated payment service. All data is fictional.

![Overview](docs/screenshots/2-overview.png)

## Features

|                                                                                         |                 Web                 |        Mobile         |
| --------------------------------------------------------------------------------------- | :---------------------------------: | :-------------------: |
| Sign up, sign in, email verification and password reset (NCSC password rules)           |                  ✓                  |           ✓           |
| **UK KYC**: name, date of birth (18+), UK address with postcode check, photo ID, selfie |                  ✓                  |      ✓ (camera)       |
| **App lock**: 6-digit passcode, auto-lock, lockout after 5 tries                        |                  ✓                  |           ✓           |
| **Biometric unlock**                                                                    | Windows Hello / Touch ID (WebAuthn) | Face ID / fingerprint |
| Strong Customer Authentication for payments over £30                                    |                  ✓                  |           ✓           |
| Available balance, top-up, hide balance                                                 |                  ✓                  |           ✓           |
| Transaction history with search and filters                                             |                  ✓                  |           ✓           |
| **QR payments**: scan to pay and request money with an expiring code                    |                  ✓                  |      ✓ (camera)       |
| **Bill splitting**: split one shop into groceries, clothes, medicine and more           |                  ✓                  |           ✓           |
| Monthly spending chart, budgets and **month-end forecast**                              |                  ✓                  |           ✓           |
| **AI categorisation** with a confidence score                                           |                  ✓                  |           ✓           |
| **Fraud warnings** that explain themselves                                              |                  ✓                  |           ✓           |
| Cashback balance and merchant offers                                                    |                  ✓                  |           ✓           |
| Light and dark mode, WCAG 2.2 AA colours, screen-reader labels                          |                  ✓                  |           ✓           |

### Bill splitting, done safely

A customer pays **£84.30** at a supermarket for food, a school jumper and paracetamol. The bank
records one "Groceries" payment. In Crystal they can split it so each item lands in the right
budget:

![Split editor](docs/screenshots/3-split-editor.png)

- **Customer-friendly, no calculator needed:** the customer types only the prices of the items
  they want to move (a £20 jumper, a £10 speaker). The "rest of the payment" line is worked out
  automatically (here £54.30 stays in Groceries), so the split always adds up. Items that cost
  more than the payment are flagged before saving, and an undo is always there.
- **Secure:** the original transaction is **never modified**. Splits are stored separately,
  re-validated on the server, versioned (so two devices cannot overwrite each other) and written
  to an audit trail. Security rules stop any client writing them directly.
- **Feeds the ML:** split lines become labelled training data for the next categoriser model.

### Fraud warnings that explain themselves

![Fraud warning](docs/screenshots/6-fraud.png)

## Tech stack

| Layer       | Technology                                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------------------------- |
| Web         | React 19, TypeScript, Vite, React Router, Testing Library                                                               |
| Mobile      | React Native 0.89, Expo SDK 58, React Navigation, expo-local-authentication, expo-secure-store, expo-camera             |
| Shared      | `@crystal/core` (domain logic, zod schemas) and `@crystal/client` (Firebase and demo back ends, app lock)               |
| Back end    | Firebase Auth, Firestore, Cloud Functions 2nd gen (Node 22), Cloud Storage, App Check, Secret Manager                   |
| Data and ML | BigQuery (Stream Firestore to BigQuery), SQL transforms, Python, scikit-learn, pandas                                   |
| Quality     | pnpm workspaces, strict TypeScript, ESLint, Prettier, Vitest, pytest, Firestore rules tests, GitHub Actions, Dependabot |

## Machine learning and data

| Model                   | Approach                                                                               | Result (held-out, synthetic data)                                             |
| ----------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Transaction categoriser | Multinomial Naive Bayes on merchant n-grams, exported to JSON and served in TypeScript | 85% accuracy, 0.74 macro F1 on **merchants never seen in training**           |
| Fraud and anomaly       | Explainable logistic risk score online; Isolation Forest offline for tuning            | Precision@k 0.90, against 0.02 for random flagging                            |
| Month-end forecast      | Pace-weighted baseline, back-tested against gradient boosting                          | Baseline MAPE 5.4% beat gradient boosting at 7.3%, so the simpler model ships |

The first evaluation scored a perfect 1.0. That was brand-name leakage between the train and test
splits, so evaluation now holds out whole brands (`GroupShuffleSplit`). See [`ml/README.md`](ml/README.md)
and the BigQuery models in [`ml/pipelines/bigquery`](ml/pipelines/bigquery).

## Run it

**Demo mode** needs no Firebase account:

```bash
corepack enable && pnpm install
pnpm dev:web        # http://localhost:5173, then "Fill in demo details"
pnpm dev:mobile     # Expo: press i / a, or scan with Expo Go
```

Demo sign-in: `demo@crystalwallet.test` / `Crystal-Demo-2026`. In the KYC flow, a last name
starting with "Review" goes to manual review and "Reject" fails the check.

**With Firebase emulators:**

```bash
pnpm --filter @crystal/functions build
pnpm emulators                      # terminal 1
pnpm seed                           # terminal 2
# apps/web/.env → VITE_BACKEND=firebase, VITE_USE_EMULATORS=true
pnpm dev:web
```

**Train the models:**

```bash
cd ml && pip install -e ".[dev]" && python -m crystal_ml.cli all && pytest
```

## Tests

| Suite                           | What it covers                                                                                       |
| ------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `packages/core` (40)            | Money, bill-split validation, budgets, forecast, fraud, KYC, QR, lock policy, Python↔TS model parity |
| `packages/client` (9)           | App lock (hashing, lockout, auto-lock), KYC gating, idempotent payments, bill splitting end to end   |
| `firebase/functions` (9)        | Ledger building, cashback, webhook signatures, KYC provider                                          |
| `firebase/functions` rules (CI) | Immutable ledger, customer isolation, allow-listed fields (Firestore emulator)                       |
| `apps/web` (4)                  | Sign-in errors, weak-passcode rejection, lock and unlock, bill split through the UI                  |
| `ml` (11)                       | Tokeniser parity, generalisation, exported model, anomaly vs random, forecast accuracy               |

## Project structure

```
apps/web            React web app
apps/mobile         React Native (Expo) app
packages/core       shared domain logic and ML inference
packages/client     shared data layer and app lock
firebase/           security rules, indexes, Cloud Functions, BigQuery export config
ml/                 training, evaluation, BigQuery SQL
docs/               architecture and screenshots
```

More detail: [Architecture](docs/ARCHITECTURE.md) · [Security model](SECURITY.md) · [Contributing](CONTRIBUTING.md)

## UK standards this project follows

- **Strong Customer Authentication** (PSD2 as retained in UK law) for payments over £30
- **FCA Consumer Duty**: plain-English, explainable fraud warnings; Cancel is the default action
- **Money Laundering Regulations 2017**: KYC before money movement; 5-year record retention
- **UK GDPR**: London data residency, data minimisation and pseudonymised analytics
- **NCSC password guidance** and **WCAG 2.2 AA**; forms follow the GOV.UK Design System patterns
- UK formats: £, DD/MM/YYYY, postcodes, Direct Debit and Faster Payments

## Licence

MIT
