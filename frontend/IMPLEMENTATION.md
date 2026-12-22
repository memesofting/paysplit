# Frontend implementation

## 1. Overview

The frontend is a Next.js App Router application located in `frontend/paysplit`. It provides the public landing page and authentication/onboarding screens for registration, login, email verification, password-reset disclosure, welcome, and Didit-hosted identity verification. It also provides dashboard, wallet, split-rule, and transaction screens.

## 2. Framework and dependency choices

- Next.js `16.5.0`
- React `19.3.1`
- React DOM `19.3.1`
- TypeScript `5`
- Tailwind CSS `4.3.3`
- ESLint `10` with Next.js configuration
- pnpm `12.15.0`

Next.js supplies routing and server/client component boundaries. Tailwind utility classes and repository components provide styling.

## 3. Directory structure

```text
app/                  App Router pages and layouts
components/auth/      Auth context, shell, and route gate components
components/landing/   Landing-page sections and navigation
components/ui/        Reusable UI primitives
lib/api/              API client, route paths, types, and error handling
lib/auth/             Authentication redirect helpers
lib/hooks/            KYC status hook
lib/validation/       Frontend Zod validation
public/               Logos and landing-page image assets
```

## 4. App Router architecture

The root layout applies global metadata, fonts, toast context, auth context, and global CSS.

Implemented routes:

| Route | Purpose |
| --- | --- |
| `/` | Landing page |
| `/register` | Account registration |
| `/verify-email` | Six-digit email verification |
| `/login` | Login |
| `/forgot-password` | Explicit unavailable-password-reset notice |
| `/welcome` | Post-registration welcome |
| `/onboarding/kyc` | Start/check Didit KYC |
| `/onboarding/kyc/result` | KYC return-state page |
| `/home` | Dashboard with salary account, wallet, split rules, recent activity |
| `/wallets` | Wallet balance and transaction history |
| `/split-rules` | Split rule CRUD |
| `/transactions` | Transaction history |

## 5. Layout and route organization

The root layout wraps all pages with `AuthProvider` and `ToastProvider`. Authentication pages use shared auth shells, cards, buttons, alerts, and route gates. Route-specific code is primarily a page component plus a client implementation component.

## 6. Design system

Styling uses Tailwind CSS utility classes, CSS custom properties in `app/globals.css`, and reusable components under `components/ui`. Fonts are configured with Inter and Sora through Next.js fonts. There is no separate component-library package.

## 7. State management

Global authentication state is provided by `AuthProvider`. It stores only public user state and loading/error status in React state; it does not store session tokens. KYC status uses a dedicated hook that polls active verification states. UI loading and form state use local React state.

## 8. Authentication integration

The frontend calls backend auth endpoints for registration, verification, resend, login, session lookup, and logout. It distinguishes `unauthenticated`, `authenticated`, and `loading` states and rechecks the session when the tab regains focus.

## 9. Session-cookie handling

The browser API client sets `credentials: "include"` on every request. The backend sets an HTTP-only session cookie. The frontend contains no `localStorage`, `sessionStorage`, or JavaScript-readable session-token logic.

## 10. API client architecture

`lib/api/config.ts` defines public route paths and API base URL. `lib/api/core.ts` normalizes JSON responses and network failures. `lib/api/client.ts` exposes auth, KYC, payment, and health functions. Browser and server fetch helpers use the shared request runner.

The public browser base URL is `NEXT_PUBLIC_API_BASE_URL`; an optional server-only `API_BASE_URL` override is available for server-side fetches.

## 11. API error handling

Backend status, message, code, and field-error envelopes are converted to `ApiError`. The UI exposes user-friendly timeout, abort, network, HTTP, and field validation errors. Validation failures use a shared field-error shape.

## 12. Form validation

Registration, login, email verification, and resend-validation rules are defined in `lib/validation/auth.ts` and/or backend Zod schemas. Frontend forms present field-level errors and loading states.

## 13. Loading, empty, error, and success states

Implemented screens include loading UI, auth/session errors, registration/verification success, KYC status states, provider-start errors, and unavailable-feature notices. Financial screens include empty states for wallets, split rules, and transactions.

## 14. Responsive design

The application uses Tailwind responsive utilities and shared centered auth shells. No dedicated mobile, tablet, and desktop screenshot test suite exists.

## 15. Accessibility

Shared components use semantic buttons and links, form labels, status alerts, and reduced-motion-aware styling where provided. A formal accessibility audit and automated accessibility test suite are not present.

## 16. Environment variables

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
API_BASE_URL=http://localhost:4000
```

`NEXT_PUBLIC_API_BASE_URL` is public browser configuration. `API_BASE_URL` is an optional server-side override and must not contain credentials.

## 17. Local setup

```bash
cd frontend/paysplit
pnpm install
cp .env.example .env.local
pnpm dev
```

The frontend expects the backend CORS origin to match `FRONTEND_URL`, normally `http://localhost:3000`.

## 18. Scripts

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start Next.js development server |
| `pnpm build` | Create production build |
| `pnpm start` | Start production server |
| `pnpm lint` | Run ESLint |

## 19. Testing and build

No frontend test runner or test files are configured in `package.json`. ESLint is the only configured validation script. In this documentation pass, lint returned 0 errors and 3 unused-import warnings.

## 20. Implemented screens

- Public landing page
- Registration
- Email verification and resend
- Login
- Explicit unavailable password-reset page
- Verified-user welcome
- KYC start and status
- KYC result route
- Dashboard (salary account, wallet summary, split rules, recent activity)
- Wallet management and transaction history
- Split rule CRUD
- Transaction history

## 21. Missing screens

- Beneficiary management UI
- Manual split trigger
- Pay-cycle history
- Receipts/statements
- Settings
- Notification center
- Functional password recovery

## 22. Known limitations

- The public landing page imports some components that lint identifies as unused.
- The frontend has no test suite.
- A real DVA UI is not implemented beyond API support.
- Provider callbacks and status refreshes depend on backend webhooks and database state.
- No deployment configuration or live URL is present.