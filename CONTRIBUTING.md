# Contributing

## Set-up

```bash
corepack enable          # gives you pnpm
pnpm install
pnpm dev:web             # web app in demo mode at http://localhost:5173
pnpm dev:mobile          # Expo; scan the QR code with Expo Go
```

## Before you open a pull request

```bash
pnpm format && pnpm lint && pnpm typecheck && pnpm test
cd ml && pytest
```

## Conventions

- **Conventional Commits** (`feat(web): …`, `fix(functions): …`).
- **Money is always integer pence.** Never use floating-point pounds.
- **Business rules live in `@crystal/core`.** Apps and functions call them, so they are written
  and tested once.
- **Server is the source of truth.** Anything to do with money is validated again in Cloud Functions.
- **Accessibility is not optional.** Use real buttons and labels, meet 4.5:1 contrast and 44px
  targets, and never rely on colour alone.
- **Plain English** for anything a customer reads (GOV.UK style): short sentences, no jargon.
