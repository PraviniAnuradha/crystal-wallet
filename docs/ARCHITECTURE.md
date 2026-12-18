# Architecture

```mermaid
flowchart LR
  subgraph Clients
    W[React web app<br/>Vite, React Router]
    M[React Native app<br/>Expo, React Navigation]
  end
  subgraph Shared packages
    C["@crystal/core<br/>money, bill splitting, budgets,<br/>ML inference, fraud, KYC rules, QR, lock policy"]
    CL["@crystal/client<br/>WalletApi: Firebase or Demo<br/>AppLockService, insights"]
  end
  subgraph Firebase [Firebase, europe-west2]
    A[Auth<br/>email + verification]
    AC[App Check]
    F[(Firestore)]
    S[(Cloud Storage<br/>KYC images)]
    FN[Cloud Functions 2nd gen<br/>payByQr, topUp, saveAllocation,<br/>submitKyc, cardWebhook]
  end
  subgraph Data [Analytics and ML]
    BQ[(BigQuery<br/>raw → staging → analytics)]
    PY[Python training<br/>scikit-learn]
  end
  KYC[KYC provider<br/>mock or Onfido]
  CARD[Card processor<br/>signed webhooks]

  W & M --> CL --> C
  CL -->|live listeners, read-only| F
  CL -->|callable, App Check| FN
  CL --> A
  CL -->|write-once uploads| S
  FN --> C
  FN -->|Admin SDK: only writer of money data| F
  FN --> KYC
  CARD -->|HMAC-signed| FN
  F -->|Stream to BigQuery extension| BQ
  BQ -->|labels from customer splits| PY
  PY -->|categoriser.json| C
```

## Key decisions

| #   | Decision                                                       | Why                                                                                                                                                                                                                                          |
| --- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Monorepo with shared `@crystal/core`**                       | Money rules, bill-split validation, fraud scoring and KYC validation are written once and run identically in the web app, the mobile app and Cloud Functions. The client validates for a good experience; the server validates for security. |
| 2   | **Integer pence everywhere**                                   | Avoids floating-point rounding errors; standard practice in UK payments.                                                                                                                                                                     |
| 3   | **Immutable ledger plus allocations**                          | A transaction is a bank fact and never changes. A customer's bill split is their _view_ of it, stored separately, versioned and audited. Budgets read both through one function (`toSpendLines`), so the two can never disagree.             |
| 4   | **Clients read, functions write**                              | Firestore rules make every money document read-only for clients. A compromised device cannot change a balance.                                                                                                                               |
| 5   | **Callable functions, not REST**                               | Auth, App Check and typed errors come built in; one less API layer to secure.                                                                                                                                                                |
| 6   | **Naive Bayes exported to JSON**                               | Tiny and fast; runs inside Cloud Functions in TypeScript with no model server or cold-start cost. Train–serve parity is enforced by shared fixtures.                                                                                         |
| 7   | **Explainable fraud scoring online, Isolation Forest offline** | Customers must be told _why_ a payment was stopped (FCA Consumer Duty). The unsupervised model tunes thresholds and watches for drift.                                                                                                       |
| 8   | **Demo back end implements the same interface**                | Reviewers can run either app with zero set-up, and UI tests run without emulators.                                                                                                                                                           |
| 9   | **KYC behind a provider interface**                            | Swap the mock for Onfido, Veriff or Yoti without touching the apps.                                                                                                                                                                          |
| 10  | **London region**                                              | UK data residency expectations.                                                                                                                                                                                                              |

## Data model (Firestore)

```
users/{uid}                         profile (client may edit displayName, marketingConsent)
  ├─ transactions/{txId}            immutable ledger (server-only writes)
  ├─ allocations/{txId}             bill splits {items[], version} (server-validated)
  ├─ budgets/{category}             monthly limits (client-writable, rules-validated)
  ├─ offers/{offerId}               cashback offers (client may toggle `active` only)
  ├─ riskEvents/{id}                fraud alerts shown to the customer
  ├─ kyc/status                     decision and check outcomes
  └─ audit/{id}                     append-only trail (no client access)
wallets/{uid}                       balancePence, cashbackPence (server-only writes)
merchants/{id}                      payee directory for QR payments
idempotency/{uid_key}               payment de-duplication (server-only)
```

## Bill-splitting flow

```mermaid
sequenceDiagram
  actor U as Customer
  participant App
  participant Core as @crystal/core
  participant Fn as saveAllocation (Cloud Function)
  participant DB as Firestore
  U->>App: Split "Meadow Superstore −£84.30"
  App->>Core: remainingToAllocate(): live "£x left to assign"
  U->>App: Groceries £51.30, Clothing £25, Health £8
  App->>Core: validateAllocation(): Save enabled only when the total is exact
  App->>Fn: {txId, items, expectedVersion}
  Fn->>DB: read transaction (never written)
  Fn->>Core: validateAllocation() again
  Fn->>DB: write allocations/{txId} v+1, plus an audit entry (one transaction)
  DB-->>App: live update → budgets and charts recalculate
```
