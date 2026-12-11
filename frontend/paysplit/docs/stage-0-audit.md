# PaySplit Frontend — Stage 0 Audit & Implementation Plan

- **Status:** Stage 0 complete. Audit and plan only; no product screens or backend modules were changed.
- **Date:** 2026-12-10
- **Repository:** `/home/memeubuntu/paysplit`
- **Branch:** `frontend-connect` at `94c9633` (clean tree before this document)
- **Frontend:** `frontend/paysplit` — Next.js `16.5.0`, React `19.3.1`, Tailwind CSS `4.3.3`, pnpm `12.15.0`
- **Backend:** Express 5 + TypeScript + Prisma 7 on port `4000`

## Sources and limitations

This audit is based on:

1. The repository source, installed Next.js documentation, backend routes/controllers/validation/services, Prisma models, and environment configuration.
2. The public Figma file scene graph, decoded through the browser because Figma MCP tools were not available. The decoded payloads are under `/tmp/opencode/figma-browser/`.
3. Figma frame metadata, text nodes, image fill hashes, component names, typography, and design variables.

**Important limitation:** screenshots could not be visually inspected by the model. This document does not claim pixel-perfect verification. Spacing, exact icon geometry, and some visual treatments must be validated in Stage 1 against exported frame images. The screen inventory below is based on frame names, dimensions, text content, and asset metadata.

---

## 0. Executive summary

### 0.1 What can be built truthfully without backend changes

These flows are fully supported by the current backend:

- Landing page (static marketing UI).
- Register, verify email with a six-digit code, resend verification, login, logout, and session restoration via `GET /api/auth/me`.
- Account creation success screen and onboarding progress based on real `emailVerified`, KYC status, and virtual-account status.
- KYC start through the Didit-hosted verification session, return/callback, status polling, and success/pending/failure states.
- Virtual-account request and display after email verification and financial KYC.
- Account details when the virtual account is assigned.
- Profile header using real fields from `GET /api/auth/me`.
- Logout from profile/settings.

### 0.2 What is blocked without backend work

The following screens cannot be implemented with real data or actions using the current API surface:

- Wallet list, wallet details, wallet balances, wallet activity, create/edit/delete/move wallet.
- Beneficiary list, add/edit beneficiary, bank/account-name resolution, beneficiary activity.
- Split-rule list, create/activate/pause/delete rule, allocation progress.
- Salary profile and setup checklist steps for income, wallet, beneficiary, and rule.
- Dashboard balances, salary partition, allocation rate, next split run, charts, and recent activity.
- Transaction history list/details/empty state and CSV export.
- Notifications list and read/unread state.
- Change password, forgot/reset password, notification preferences, device management.
- Analytics.
- Admin login/overview/users/settings.
- Money-moving actions: send to beneficiary, move wallet balance, card funding, and automated split execution.

The main blockers are not visual. They are missing endpoints and several schema mismatches, especially the single-wallet data model.

### 0.3 Decisions required before Stage 1

1. **Is backend expansion allowed in this project?** Real wallets, salary profiles, transactions, notifications, and split-rule management require new backend modules and at least one Prisma migration. If the work must be frontend-only, those screens must ship as honest "not available yet" states, which will diverge from Figma.
2. **Multi-wallet model:** Extend `Wallet` to one-to-many per user (recommended), or collapse the design to a single wallet per user (large design deviation).
3. **Session before email verification:** Auto-login immediately after registration to match the Figma flow (recommended), or require an explicit login after OTP verification (safer, but adds a step not shown in the design).
4. **KYC implementation:** Use Didit's hosted flow (required by the backend) rather than rebuilding BVN/NIN/liveness capture forms in our UI.
5. **Admin scope:** Defer admin until admin APIs and a role guard exist, or explicitly schedule the backend admin module.
6. **Password reset:** Add backend reset endpoints in Stage 1, or hide the Forgot/Reset Password entry points until the backend supports them.
7. **Landing navigation:** The design shows About/Blog/Contact/Pages and App Store/Google Play links, but no destinations exist. Confirm whether to omit, disable, or build those pages later.

---

## 1. Baseline

### 1.1 Frontend

The frontend is a fresh Next.js App Router scaffold:

- `app/page.tsx`, `app/layout.tsx`, and `app/globals.css` are default create-next-app content.
- `public/` contains only default SVGs (`file`, `globe`, `next`, `vercel`, `window`).
- No API client, auth code, design tokens, components, fonts, or product routes exist.
- `next.config.ts` enables:
  - `experimental.agentFeedback`
  - `cacheComponents`
  - `partialPrefetching`
  - Tailwind Turbopack CSS rule
- `AGENTS.md` requires reading the installed version-specific Next.js docs before writing code. Relevant docs were reviewed: App Router layouts/pages, server/client components, data fetching, mutations, route handlers, authentication, and authentication with Cache Components.
- Path alias `@/*` maps to the frontend root.

Baseline verification:

- `pnpm lint` passes.
- `pnpm build` passes and currently emits only `/` and `/_not-found`.

### 1.2 Backend

- Express app in `backend/src/app.ts`, server on port `4000`.
- Mounted modules:
  - `/api/auth`
  - `/api/kyc`
  - `/api/payments`
  - `/api/webhooks/didit`
  - `/api/webhooks/paystack`
  - `/health`
- Auth sessions are database-backed and delivered through an HTTP-only cookie named `paysplit_session` by default. The raw token is never returned in JSON.
- Cookie options: `httpOnly`, `secure` in production or when `COOKIE_SECURE=true`, `sameSite` defaults to `lax`, `path=/`, optional `COOKIE_DOMAIN`, max age defaults to 7 days.
- `authenticate` resolves the cookie to a database session and attaches the user. Client input never supplies identity.
- `requireFinancialKyc` requires an authenticated session, verified email, and a latest KYC record with `VERIFIED`.
- Money-moving behavior is deliberately gated; the frontend must not bypass it.

### 1.3 Environment and CORS mismatch

Current values:

- `backend/.env` → `FRONTEND_URL=http://localhost:5173`
- `backend/.env.example` → `FRONTEND_URL=http://localhost:5173`
- Next.js dev origin → `http://localhost:3000`

The CORS middleware only reflects the configured origin and sends `Access-Control-Allow-Credentials: true`. A browser on `localhost:3000` calling `localhost:4000` with credentials will therefore fail until `FRONTEND_URL` is corrected. Do **not** solve this with a wildcard or by allowing every origin.

Required local correction:

```dotenv
FRONTEND_URL=http://localhost:3000
```

This must be changed in the local `backend/.env` and in `backend/.env.example`. The Next.js origin must stay on port `3000`.

### 1.4 Backend behavior that shapes the UI

- Registration does **not** create a session and does **not** verify email.
- Login is allowed before email verification, but financial operations remain blocked by `requireFinancialKyc`.
- Verification is a six-digit code, not a link.
- KYC is a Didit-hosted verification URL. Our backend accepts an empty `POST /api/kyc/start` body and does not accept BVN/NIN/liveness data from our frontend.
- Virtual accounts require verified email, a latest KYC status of `VERIFIED`, and first name, last name, and phone number.
- Notifications, wallets, beneficiaries, split rules, pay cycles, executions, allocations, transfers, ledger entries, and audit logs exist in Prisma, but most have no HTTP endpoints yet.

---

## 2. Screen inventory

Frame sizes are in Figma pixels. Mobile frames are approximately `390×844`; desktop consumer frames are `1440×...`; the landing frame is approximately `1440×903–939`. Several frames are duplicate variants or loose component frames; they are consolidated below.

### 2.1 Mobile — App Design

Source canvas: `App Design` (`1:9`), primary implementation source.

| ID | Screen / frame | Figma node | Size | Notes / states | Proposed route |
|---|---|---|---|---|---|
| M01 | Splash | `6119:2154` | 390×844 | No text; brand splash | App loading state; no standalone route |
| M02 | Login | `6119:2239`, `6528:2941` | 390×844 | Email, password, forgot password, sign up, switch account | `/login` |
| M03 | Create Account | `6127:2805` | 390×844 | First name, last name, email, sign up | `/register` |
| M04 | OTP Verification | `6127:3256` | 390×844 | Six-digit code, resend, verify email | `/verify-email` |
| M05 | Account Creation Success | `6143:2143` | 390×844 | Welcome, two onboarding steps, go to dashboard, continue to KYC | `/welcome` |
| M06 | Forgot Password — request | `6565:9296` | 390×844 | Registered email, continue | `/forgot-password` (blocked) |
| M07 | Forgot Password — OTP | `6565:9423` | 390×844 | Same OTP pattern as email verification | `/forgot-password/verify` (blocked) |
| M08 | Reset Password | `6565:9532` | 390×844 | New password, confirm password | `/reset-password` (blocked) |
| M09 | KYC — Profile Basics | `6146:3479` | 390×844 | Phone, residence country, currency/region, continue | `/onboarding/kyc` |
| M10 | KYC — Identity (Nigerian BVN) | `6155:6115` | 390×844 | BVN input, continue | Didit-hosted; no separate route |
| M11 | KYC — Identity (International ID) | `6165:6834` | 390×844 | Driver's license / file upload | Didit-hosted; no separate route |
| M12 | KYC — Biometrics Liveness | `6166:8823` | 390×844 | Face frame, take shot | Didit-hosted; no separate route |
| M13 | KYC Successful | `6166:8980` | 390×844 | Identity approved, skip, continue to setup | `/onboarding/kyc/result` |
| M14 | Verify BVN OTP | `6446:6492` | 390×844 | Loose frame; code sent to masked phone | Not supported by current backend |
| M15 | Homepage — populated | `6291:8909`, `6412:7913`, `6418:11736` | 390×1553 / 1587 | Balance, wallets, split chart, activity, bottom nav | `/home` |
| M16 | Homepage — empty/new user | `6699:10460`, `6279:6835`, `6303:9754`, `6699:10064` | 390×1243–1327 | Zero/empty balances, no information, onboarding prompt | `/home` (empty state) |
| M17 | Onboarding overlay — 34% | `6279:7468` | 390×844 | Account setup progress modal | `/home` overlay |
| M18 | Onboarding overlay — 50% | `6713:11186` | 390×844 | Account setup progress modal | `/home` overlay |
| M19 | Onboarding overlay — 100% | `6713:11281` | 390×844 | Setup complete modal | `/home` overlay |
| M20 | Notifications | `6579:13919` | 390×844 | All / unread / read, today/yesterday groups | `/notifications` |
| M21 | History — list | `6279:7589` | 390×844 | All / wallets / transfer, export, month grouping | `/history` |
| M22 | History — details | `6325:10583` | 390×844 | Amount, reference, timestamp, destination | `/history/[id]` |
| M23 | History — empty | `6325:10848` | 390×844 | No transaction yet | `/history` empty state |
| M24 | Wallet — list | `6330:11220` | 390×844 | Wallet cards, categories, targets, recent activity | `/wallets` |
| M25 | Wallet — details | `6453:8588` | 390×1025 | Balance, total allocated, moved back, goal, linked rule | `/wallets/[id]` |
| M26 | Wallet — all activities | `6458:11111`, `6479:13090` | 390×844 | Money in / money out / all | `/wallets/[id]/activity` |
| M27 | Create Wallet overlay | `6479:13414` | 390×844 | Name, category, target, accent color, save | `/wallets/new` or modal |
| M28 | Wallet Created success | `6565:9993`, `6713:10902` | 390×844 | Close, go home | success modal |
| M29 | Wallet actions | `6579:12534`, `6579:12545` | 102×134 / 102×96 | Edit, delete, move | contextual menu |
| M30 | Beneficiary — list | `6676:10078`, `6479:14000` | 390×844 | Destination tabs, next split, add beneficiary | `/beneficiaries` |
| M31 | Beneficiary — empty | `6490:14702` | 390×844 | No saved beneficiary, add | `/beneficiaries` empty state |
| M32 | Add Beneficiary overlay | `6490:14826` | 390×844 | Bank, category, account number, narration | `/beneficiaries/new` or modal |
| M33 | Beneficiary — details | `6490:15005` | 390×985 | Transfer history, account, linked rule, reconfigure | `/beneficiaries/[id]` |
| M34 | Beneficiary transfer details | `6495:15232` | 390×844 | Salary/transfer details | `/history/[id]` |
| M35 | Split Rules — list | `6334:11769` | 390×940 | Allocation progress, rules, filters, add rule | `/split-rules` |
| M36 | Create/Activate Split Rule | `6501:15820`, `6579:11908` | 390×844 | Rule name, destination, wallet/beneficiary, method, priority | `/split-rules/new` or modal |
| M37 | Split Rule — details | `6501:16077` | 390×844 | Percentage, amount, destination, condition, method | `/split-rules/[id]` |
| M38 | Split Rule Created | `6565:10085` | 390×844 | Close, go home | success modal |
| M39 | Select Beneficiary overlay | `6579:12145`, `6579:12848` | 390×844 | Beneficiary picker | picker |
| M40 | Select Wallet overlay | `6579:12396`, `6579:12890` | 390×844 | Wallet picker | picker |
| M41 | Split rule actions | `6579:12516` | 102×134 | Edit, pause, delete | contextual menu |
| M42 | Setup — Income Salary Info | `6365:12847` | 390×844 | Employer, monthly salary, payday, next | `/onboarding/setup/income` |
| M43 | Setup — Create First Wallet | `6370:14609` | 390×935 | Name, target, category, accent color, next | `/onboarding/setup/wallet` |
| M44 | Setup — Create Beneficiary | `6370:14948` | 390×935 | Bank, account number, category, narration, create rule | `/onboarding/setup/beneficiary` |
| M45 | Setup — Create Split Rule | `6370:15517`, `6579:12554` | 390×1086 | Destination, wallet/beneficiary, method, priority, complete | `/onboarding/setup/rule` |
| M46 | Setup — Add Payment Method | `6370:14189` | 390×844 | Card number, expiry, CVV; loose frame | Not supported; replace with dedicated-account instructions |
| M47 | Profile/settings | `6385:15867` | 390×844 | Identity, account details, notifications, security, logout, delete | `/profile` |
| M48 | Notification Preference | `6389:16794` | 390×844 | Push, SMS, email toggles | `/profile/notifications` (blocked) |
| M49 | Change Password | `6389:17022` | 390×844 | Current password, new password | `/profile/security/password` (blocked) |
| M50 | Device Management | `6389:17105` | 390×844 | Active devices, last seen, log out all | `/profile/security/devices` (blocked) |
| M51 | Account Details (bank) | `6389:17534` | 390×844 | Account number, name, bank | `/profile/account` |
| M52 | Profile Details | `6572:11224` | 390×844 | Full name, email, phone, employer, salary, payday | `/profile/account/edit` (partly blocked) |
| M53 | Analytics | `6446:8139` | 390×844 | Hidden/stub frame containing only "Profile" | `/analytics` (deferred) |

### 2.2 Desktop — Web App design, user flow

Source canvas: `Web App design` (`1:8`).

| ID | Screen / frame | Figma node | Size | Notes / states | Proposed route |
|---|---|---|---|---|---|
| W01 | Dashboard — populated | `6003:23263`, `6170:43282`, `6170:43778` | 1440×1379 | Sidebar, greeting, salary allocation chart, wallets, activity | `/home` |
| W02 | Switch Account modal | `6170:43191` | 400×418 | Account tier, virtual account, logout, profile | `/profile` / modal |
| W03 | Logout confirmation modal | `6170:44337` | 400×225 | Terms acknowledgement, cancel, sign out | logout modal |
| W04 | Dashboard — empty/onboarding | `6510:11399`, `6517:11974` | 1440×1551 | No rule, no wallets, zero balance | `/home` empty state |
| W05 | Financial onboarding overlay | `6510:10395` | 420×581 | 34% progress, signup/KYC/setup steps | `/home` overlay |
| W06 | Login modal | `6016:25416` | 540×565 | Email, password, remember, forgot, confirm | `/login` |
| W07 | Create account modal | `6016:25789` | 540×525 | First/last name, email/phone, sign up | `/register` |
| W08 | OTP verification modal | `6016:26064` | 540×376 | Check email, resend, cancel/confirm | `/verify-email` |
| W09 | Account creation success modal | `6026:26835` | 803×638 | Go to dashboard, continue to KYC | `/welcome` |
| W10 | Landing frames | `6239:53804`, `6239:53883`, `6239:53956`, `6239:54028`, `6239:54100` | 1440×903 | Nav, hero, app-store buttons | `/` |
| W11 | Transactions list | `6049:27749` | 1440×867 | Filters, table, export CSV, pagination | `/history` |
| W12 | Receipt page | `6170:44388` | 1440×952 | Recent activity, filters, full ledger | `/history` |
| W13 | Receipt modal | `6517:13016` | 480×567 | Amount, destination, timestamp, reference, export | `/history/[id]` |
| W14 | Destinations — wallet list | `6049:28190`, `6239:54200` | 1440×980 / 906 | Wallet cards, target progress, activity | `/wallets` |
| W15 | Create wallet page | `6170:44876` | 1440×906 | Wallet cards and recent activity | `/wallets/new` |
| W16 | Create wallet modal | `6170:45279` | 678×471 | Name, category, target, accent, save | modal |
| W17 | Beneficiary list | `6245:55273` | 1440×906 | Table, filters, add beneficiary | `/beneficiaries` |
| W18 | Add beneficiary modal | `6245:55671` | 678×577 | Bank, account, category, narration | modal |
| W19 | Wallet details/edit | `6451:13405` | 1440×1008 | Balance, allocation, moved back, goal, history | `/wallets/[id]` |
| W20 | Beneficiary details | `6451:14445` | 1440×1036 | Account details, category, linked rule, wallet balance | `/beneficiaries/[id]` |
| W21 | Split Rules list | `6057:29667`, `6170:42046` | 1440×1226 | Allocation progress, rules table, filters | `/split-rules` |
| W22 | Create Split Rule modal | `6170:42536`, `6170:42779`, `6170:43021` | 678×736 / 454×759 | Destination, wallet, method, condition, mode, priority | `/split-rules/new` |
| W23 | KYC — Profile Basics | `6096:31261` | 1440×951 | Phone, country, continue | `/onboarding/kyc` |
| W24 | KYC — Identity Verification | `6101:32131` | 1440×951 | BVN/NIN, international ID, verify | Didit-hosted |
| W25 | KYC — BVN/NIN | `6101:32361` | 1440×951 | BVN/NIN inputs, masked phone | Didit-hosted |
| W26 | KYC — Biometrics Liveness | `6101:32605`, `6412:10465` | 1440×951 | Face frame, take shot | Didit-hosted |
| W27 | KYC — Result modal | `6101:33210` | 415×485 | Identity approved, close, continue to setup | `/onboarding/kyc/result` |
| W28 | KYC — Upload ID | `6517:12778` | 1440×951 | Drag/drop PNG/JPG up to 2MB | Didit-hosted |
| W29 | Setup checklist — dashboard | `6113:34494` | 1440×1004 | Onboarding steps, payment method | `/onboarding/setup` |
| W30 | Setup — link card | `6138:36796` | 1440×1004 | Card number, expiry, PIN, CVV | Not supported |
| W31 | Setup — link bank | `6142:37575` | 1440×1004 | Account number, bank select | Not supported |
| W32 | Setup — create wallet | `6142:38264` | 1440×1004 | Name, category, target, accent color | `/onboarding/setup/wallet` |
| W33 | Setup — create beneficiary | `6148:38951` | 1440×1004 | Bank, account, category, narration | `/onboarding/setup/beneficiary` |
| W34 | Setup — create split rule | `6156:39916` | 1440×1004 | Destination, wallet, method, condition, mode, priority | `/onboarding/setup/rule` |
| W35 | Profile & Setting | `6187:45479` | 1440×1249 | Profile, tier, account details, wallets, support | `/profile` |
| W36 | Card front | `6211:51146` | 62×39 | Card art, number, expiry, CVV | decorative component |
| W37 | Analytics | `6211:49392` | 1440×1262 | Salary allocation chart and month series | `/analytics` (deferred) |
| W38 | Salary source modal | `6113:36274` | 678×493 | Employer, monthly salary, payday | `/onboarding/setup/income` |

### 2.3 Desktop — Admin

Source: `Admin` section of the Web App design.

| ID | Screen | Figma node | Size | Notes | Status |
|---|---|---|---|---|---|
| A01 | Admin Login | `6640:7833` | 1440×949 | Role selection, email/password, terms | Deferred; no admin role guard/API |
| A02 | Admin Overview | `6464:17770` | 1440×1199 | Users, verification, salary payments | Deferred |
| A03 | Manage Users — list | `6464:19586`, `6640:8085` | 1440×1199 | Filters, user table, KYC, salary account | Deferred |
| A04 | Manage Users — detail tabs | `6497:6526`, `6560:14249`, `6560:15035`, `6560:16571`, `6634:6464` | 1440×939–1349 | Overview, rules, wallets, beneficiaries, account | Deferred |
| A05 | Admin Settings | `6464:20118` | 1440×962 | Admin profile, account details, wallets | Deferred |

Admin cannot be built truthfully until backend admin endpoints and an admin-only authorization guard exist. `UserRole.ADMIN` exists in Prisma, but there is no admin promotion flow, admin middleware, or admin API.

### 2.4 Landing page

Source: `Landing Page` canvas.

| ID | Screen | Figma node | Size | Notes |
|---|---|---|---|---|
| L01 | Landing Page | `Landing Page` canvas, plus `6012:24297`, `6229:51699` | 1440×903–939 | Nav (`Home`, `About PaySplit`, `Blog`, `Contact`, `Pages`), Login/Get Started, hero copy, App Store/Google Play buttons, MacBook/card mockup |

The landing frame's decoded text is limited to navigation, hero copy, app-store labels, and login/get-started actions. Do not invent sections that are not in the design. The About/Blog/Contact/Pages destinations and app-store URLs are not defined in the repository.

### 2.5 Figma sections that are not product screens

- `Style Guide / Design system`, `Icons`, `Internal Only Canvas`, `Cover Page`, `Designers Info`, `Design Walkthrough`, `empty page`.
- Component frames such as `Button`, `Input`, `Cards`, `_StatusBar-*`, `Badge`, `_Step base`, and loose `Actions` menus.
- Hidden frames (for example the desktop split-rule field-behavior note `6170:43021`) are implementation notes, not additional routes.

---

## 3. Route map

### 3.1 App Router structure

Recommended route groups:

```text
app/
  layout.tsx                       # fonts, metadata, global CSS
  (marketing)/
    page.tsx                       # landing
  (auth)/
    layout.tsx                     # centered auth shell
    login/page.tsx
    register/page.tsx
    verify-email/page.tsx
    forgot-password/page.tsx       # only if backend endpoints exist
    reset-password/page.tsx        # only if backend endpoints exist
  (onboarding)/
    layout.tsx                     # authenticated + email verification gate
    welcome/page.tsx
    onboarding/
      kyc/page.tsx
      kyc/result/page.tsx
      setup/page.tsx
      setup/income/page.tsx
      setup/wallet/page.tsx
      setup/beneficiary/page.tsx
      setup/rule/page.tsx
      setup/complete/page.tsx
  (app)/
    layout.tsx                     # authenticated app shell
    home/page.tsx
    history/page.tsx
    history/[id]/page.tsx
    wallets/page.tsx
    wallets/[id]/page.tsx
    wallets/[id]/activity/page.tsx
    beneficiaries/page.tsx
    beneficiaries/[id]/page.tsx
    split-rules/page.tsx
    split-rules/[id]/page.tsx
    notifications/page.tsx
    analytics/page.tsx
    profile/page.tsx
    profile/account/page.tsx
    profile/notifications/page.tsx
    profile/security/password/page.tsx
    profile/security/devices/page.tsx
  (admin)/
    admin/login/page.tsx           # deferred
    admin/page.tsx                 # deferred
    admin/users/page.tsx           # deferred
    admin/users/[id]/page.tsx      # deferred
    admin/settings/page.tsx        # deferred
```

Use `app/(marketing)`, `app/(auth)`, etc. as route groups, not URL segments. The URLs above are the actual paths.

### 3.2 Route access rules

| Route | Access | Behavior |
|---|---|---|
| `/` | Public | Landing page. If a valid session exists, still show landing; link to `/home`. |
| `/login` | Public | If authenticated, redirect to `/home` or `next` query. |
| `/register` | Public | If authenticated, redirect to `/home`. |
| `/verify-email` | Public with pending email | Accepts `?email=`. If already verified, offer login. |
| `/forgot-password` | Public | Only if backend reset endpoints exist. |
| `/reset-password` | Public | Only if backend reset endpoints exist. |
| `/welcome` | Authenticated | If KYC is already verified, offer `/home`; otherwise continue to KYC. |
| `/onboarding/kyc` | Authenticated + email verified | Show status; start Didit; redirect to `verificationUrl`. |
| `/onboarding/kyc/result` | Authenticated + email verified | Poll status; show verified/pending/rejected/failed. |
| `/onboarding/setup/*` | Authenticated + email verified | Setup checklist. KYC is required only for actions the backend gates. |
| `/home` and app routes | Authenticated | App shell. KYC is not a hard redirect; show onboarding prompts. |
| `/admin/*` | Admin role | Deferred until backend admin guard exists. |

### 3.3 Redirects

- Unauthenticated app/onboarding request → `/login?next=<encoded path>`.
- Authenticated `/login` or `/register` → `/home` or `next`.
- Authenticated but email unverified on app/onboarding routes → `/verify-email?email=<email>`.
- KYC `VERIFIED` and user opens `/onboarding/kyc` → show success or redirect `/onboarding/setup/complete`.
- KYC `REJECTED`/`FAILED` → remain on KYC page and allow retry.
- Virtual account `NOT_ASSIGNED`/`PENDING` → show status, not a fake account number.
- Virtual account `FAILED` → show retry, with provider error message if safe.

### 3.4 Responsive strategy

Use one Next.js app with two shell treatments rather than separate mobile and desktop apps:

- **Mobile (< 768px):** 390px-first layout, bottom tab bar (`Home`, `History`, `Destination`, `Split Rules`), full-width sheets/modals, safe-area padding.
- **Tablet (768–1279px):** sidebar or compact navigation, max-width content, two-column cards where appropriate.
- **Desktop (≥ 1280px):** 1440px design reference, left sidebar, top bar, content grid, tables instead of cards where the desktop design uses tables.
- Auth screens: full-bleed on mobile; centered card on desktop.

The same route renders both; differences are layout and density, not duplicated screens. Preserve hierarchy: greeting/header, primary balance/status, allocation, activity.

### 3.5 Navigation mapping

Mobile bottom tabs:

- `Home` → `/home`
- `History` → `/history`
- `Destination` → `/wallets` with a segmented control for `Beneficiaries` (`/beneficiaries`)
- `Split Rules` → `/split-rules`

Desktop sidebar/top nav:

- `Dashboard` → `/home`
- `Transactions` → `/history`
- `Destination` / `My Wallet` → `/wallets`
- `Split Rules` → `/split-rules`
- `Profile` → `/profile`
- `Contact` → support destination (`mailto:` or support page), not a fake screen
- `Invoices` → **no backend model or screen content**. Do not invent an invoice feature. Omit or mark as unavailable until defined.

---

## 4. API map

### 4.1 Runtime configuration

Recommended frontend environment:

```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
```

For server-side Next.js fetches that need the cookie, use a server-only variable with the same value if desired:

```dotenv
API_BASE_URL=http://localhost:4000
```

No secrets belong in `NEXT_PUBLIC_*`. The API base URL is not a secret.

Backend CORS:

```dotenv
FRONTEND_URL=http://localhost:3000
```

Do not use `*` and do not reflect arbitrary origins.

### 4.2 Response and error conventions

Success envelope:

```json
{
  "status": "success",
  "message": "optional human-readable message",
  "data": {}
}
```

Error envelope:

```json
{
  "status": "error",
  "message": "Human-readable message",
  "code": "OPTIONAL_MACHINE_CODE",
  "errors": [
    { "field": "email", "message": "Please provide a valid email address" }
  ]
}
```

Frontend rules:

- Treat `status` as the primary success flag; do not rely on HTTP 200 alone if a body is present.
- Map `errors[]` to form fields by `field`.
- Never display raw provider responses or stack traces.
- `401` → clear client session state and redirect to login.
- `403 EMAIL_NOT_VERIFIED` → redirect/prompt `/verify-email`.
- `403 KYC_VERIFICATION_REQUIRED` → prompt `/onboarding/kyc`.
- `409 KYC_ALREADY_VERIFIED` → refresh KYC status and show success.
- `422 CUSTOMER_DETAILS_REQUIRED` → prompt profile update (first/last name, phone) before virtual account.
- `502 KYC_PROVIDER_ERROR` → show retry, do not claim verification started.
- `503` email delivery → tell the user the email could not be sent and offer resend.
- Validation `400` → field-level errors.
- `5xx` → generic retry state, with a request reference if available.

### 4.3 Existing endpoints

| Method | Path | Auth / gates | Request | Response | Frontend use |
|---|---|---|---|---|---|
| `POST` | `/api/auth/register` | Public | `email`, `password` (12–128), `firstName`, `lastName`, optional `phoneNumber` | `201` user + `verificationEmailDelivered`; `400`; `409`; `500` | `/register` |
| `POST` | `/api/auth/verify-email` | Public | `email`, six-digit `code` | `200`; `400` invalid; `500` | `/verify-email` |
| `POST` | `/api/auth/resend-verification` | Public | `email` | `200` generic; `503` delivery failure; `500` | OTP resend |
| `POST` | `/api/auth/login` | Public | `email`, `password` | `200` user + HTTP-only session cookie; `401`; `500` | `/login` |
| `GET` | `/api/auth/me` | Session | — | `200` public user; `401` | Session restore, app guard, profile header |
| `POST` | `/api/auth/logout` | Session | — | `200`; clears cookie; `401` | Logout |
| `POST` | `/api/kyc/start` | Session + empty strict body | `{}` | `201` created / `200` existing active; `data.kyc.verificationUrl`; `409` already verified; `502` provider | Start Didit flow |
| `GET` | `/api/kyc/status` | Session | — | `200` `{status, isVerified, kyc}`; `NOT_STARTED` when none; `500` | KYC gate and result polling |
| `POST` | `/api/payments/virtual-account` | Session + verified email + latest KYC `VERIFIED` | Empty/any? Controller ignores body | `200` active / `202` pending; account fields; `403`; `404`; `422`; `502` | Request account after KYC |
| `GET` | `/api/payments/virtual-account` | Session | — | `200` account fields or `{status:"NOT_ASSIGNED"}` | Account card/details |
| `GET` | `/health` | Public | — | `200` running message | Health check only |

Public user shape:

```text
id, email, firstName, lastName, phoneNumber, role, status,
emailVerifiedAt, createdAt, updatedAt, emailVerified
```

KYC status values:

```text
NOT_STARTED, PENDING, PROCESSING, IN_REVIEW, VERIFIED, REJECTED, EXPIRED, FAILED
```

Virtual-account status values:

```text
NOT_ASSIGNED, PENDING, ACTIVE, FAILED (plus SUSPENDED/CLOSED in the Prisma enum)
```

### 4.4 Screen/domain coverage matrix

| Domain | Screens | Current backend coverage | Missing for a real screen |
|---|---|---|---|
| Auth | M02–M08, W06–W09 | Register, verify, resend, login, logout, me | Password reset/change; auto-login policy |
| KYC | M09–M14, W23–W28 | Start Didit, status poll, webhook | Profile update (phone), country/currency fields; frontend callback route/config |
| Dashboard | M15–M19, W01–W05 | Me, KYC status, virtual-account status | Balances, wallet totals, split allocation, next run, charts, recent activity, unread count |
| History | M21–M23, W11–W13 | None | Ledger/transaction read model, filters, pagination, export |
| Wallets | M24–M29, W14–W16, W19 | Prisma model only | Multi-wallet schema, CRUD, balances, activity, move |
| Beneficiaries | M30–M34, W17–W18, W20 | Prisma model only | CRUD, bank list, account-name resolution, activity |
| Split rules | M35–M41, W21–W22 | Prisma model only | CRUD, pause/activate, summary, condition/mode/wallet fields |
| Setup checklist | M42–M46, W29–W34 | KYC/virtual account only | Salary profile, wallets, beneficiaries, rules; card/bank linking is unsupported |
| Notifications | M20 | Prisma model only | List, read/unread, read-all, unread count, preferences |
| Profile/settings | M47–M52, W02–W03, W35–W36 | Me, virtual account | Profile update, avatar, password, sessions/devices, preferences, delete |
| Analytics | M53, W37 | None | Aggregated analytics read model |
| Admin | A01–A05 | None | Admin guard, metrics, users, payments, settings |

### 4.5 Backend enums the UI must surface honestly

- `KYCVerificationStatus`: `PENDING`, `PROCESSING`, `IN_REVIEW`, `VERIFIED`, `REJECTED`, `EXPIRED`, `FAILED`.
- `FinancialAccountStatus`: `PENDING`, `ACTIVE`, `FAILED`, `SUSPENDED`, `CLOSED`.
- `BeneficiaryStatus`: `PENDING`, `ACTIVE`, `DISABLED`.
- `PaymentStatus`: `PENDING`, `PROCESSING`, `SUCCESSFUL`, `FAILED`, `REVERSED`.
- `TransferStatus`: `PENDING`, `PROCESSING`, `SUCCESSFUL`, `FAILED`, `REVERSED`.
- `PayCycleStatus`: `EXPECTED`, `RECEIVED`, `PROCESSING`, `COMPLETED`, `PARTIALLY_COMPLETED`, `CANCELLED`, `FAILED`.
- `SplitExecutionStatus`: `PENDING`, `PROCESSING`, `COMPLETED`, `PARTIALLY_COMPLETED`, `FAILED`, `CANCELLED`.
- `SplitAllocationStatus`: `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`, `CANCELLED`.
- `NotificationStatus`: `PENDING`, `SENT`, `FAILED`, `READ`, `UNREAD`.

No screen may display a success balance, completed transfer, or completed split unless the backend status says so.

---

## 5. Missing backend work

The list below is a contract proposal, not implemented work. Paths are suggestions and should follow the backend's existing module/controller/service/validation conventions.

### 5.1 Schema gaps

| Area | Current model | Gap |
|---|---|---|
| Wallets | `Wallet.userId @unique`, `User.wallet Wallet?` | Design requires multiple named wallets per user. Change to one-to-many, add `category`, `targetAmountKobo`, `accentColor`, and a ledger mapping. |
| Wallet balances | No balance column; `LedgerAccount` exists | Add a deterministic ledger account per wallet or a `ledgerAccountId` relation; derive available/allocation/moved balances from ledger entries. |
| Salary profile | `PayCycle` only has `expectedPayDate` and status | Add employer, monthly salary amount, payday/source, or a dedicated `SalaryProfile` model. |
| Beneficiaries | Account fields only | Add optional `category` and `narration`; map paused to `DISABLED` or add a paused state. |
| Split rules | `name`, `type`, `destination`, `amountKobo`, `percentageBasisPoints`, `beneficiaryId`, `priority`, `isActive` | Add `walletId` for savings destination, qualifying-inflow condition, execution mode, and any monthly-target fields. |
| Notifications | Model exists with `EMAIL`/`IN_APP` channels | Add user notification preferences (push/SMS/email) or a separate preference model; the current channel enum does not include push/SMS. |
| Sessions/devices | `Session` has token hash, expiry, revokedAt | Add `userAgent`, `ipAddress`, `lastSeenAt` or device metadata for the device list. |
| Password reset | `EmailVerificationToken` exists | Add a password reset token model or a purpose-scoped token; never log reset secrets. |
| Profile | `User` has name/email/phone | Add country/currency/avatar/tier only if the design must be backed by real data; otherwise omit those elements. |
| Admin | `UserRole.ADMIN` exists | Add admin authorization middleware and admin APIs; no admin module exists. |
| Transfers | `Transfer`/`TransferAttempt` exist | Add Paystack recipient/transfer integration. Current adapter only supports customer and dedicated account. |

Recommended wallet migration direction:

```text
User.wallet Wallet?        -> User.wallets Wallet[]
Wallet.userId @unique      -> Wallet.userId (indexed, not unique)
Wallet + category, targetAmountKobo, accentColor, ledgerAccountId?
```

This is a backend architecture change, but it is required for the supplied design. If it is rejected, the frontend must collapse all wallet screens into a single wallet, which is a significant design deviation.

### 5.2 P0 — required for a truthful first authenticated dashboard

| Method | Proposed path | Purpose | Notes |
|---|---|---|---|
| `PATCH` | `/api/users/me` | Update first name, last name, phone number | Needed for KYC customer details and profile basics. Validate and return the public user. |
| `GET` | `/api/dashboard/summary` | One read model for the home screen | Returns account status, wallet totals, allocation rate, next split run, fund status, recent activity, unread notifications. Nullable fields are acceptable; never invent zeros. |
| `GET` | `/api/accounts/collection` | Salary/collection account with balance | Account number/name/bank/status plus derived available balance. Could be an extension of the virtual-account endpoint. |
| `GET` | `/api/transactions` | History list | Cursor pagination, filters (`type`, `status`, `from`, `to`), stable reference, amountKobo, direction, destination, timestamp. |
| `GET` | `/api/transactions/:id` | History details/receipt | Full safe record; no provider secrets. |
| `GET` | `/api/notifications` | Notification list | Cursor pagination, filter `all/unread/read`, grouped by day on the client. |
| `PATCH` | `/api/notifications/:id/read` | Mark one read | Idempotent. |
| `POST` | `/api/notifications/read-all` | Mark all read | Returns updated unread count. |
| `GET` | `/api/notifications/unread-count` | Header badge | Cheap count endpoint. |

### 5.3 P1 — wallets, beneficiaries, rules, setup

| Method | Proposed path | Purpose |
|---|---|---|
| `GET` | `/api/wallets` | List wallets with derived balances and target progress |
| `POST` | `/api/wallets` | Create wallet (`name`, `category`, `targetAmountKobo`, `accentColor`) |
| `GET` | `/api/wallets/:id` | Wallet details, linked rules, recent activity |
| `PATCH` | `/api/wallets/:id` | Rename, retarget, recolor; not balance-changing |
| `DELETE` | `/api/wallets/:id` | Soft-delete/close; reject if allocations/history exist |
| `GET` | `/api/wallets/:id/activity` | Money in/out/all, paginated |
| `POST` | `/api/wallets/:id/move` | Internal move to main salary; ledger-backed, idempotent |
| `GET` | `/api/beneficiaries` | List with status, bank, masked account, linked rule, next split |
| `POST` | `/api/beneficiaries` | Create beneficiary; resolve account name first |
| `GET` | `/api/beneficiaries/:id` | Details and transfer history |
| `PATCH` | `/api/beneficiaries/:id` | Update category/narration/status |
| `DELETE` | `/api/beneficiaries/:id` | Soft-disable; reject if active rules reference it |
| `GET` | `/api/beneficiaries/:id/transfers` | Transfer history |
| `GET` | `/api/banks` | Bank list for selectors |
| `POST` | `/api/beneficiaries/resolve` | Resolve account number + bank code to account name |
| `GET` | `/api/split-rules` | List with destination names, status, allocated-this-month |
| `POST` | `/api/split-rules` | Create rule |
| `GET` | `/api/split-rules/:id` | Rule details |
| `PATCH` | `/api/split-rules/:id` | Edit name/amount/percentage/priority/condition/mode |
| `POST` | `/api/split-rules/:id/activate` | Activate |
| `POST` | `/api/split-rules/:id/pause` | Pause |
| `DELETE` | `/api/split-rules/:id` | Delete only if no allocations; otherwise pause |
| `GET` | `/api/split-rules/summary` | Allocation progress, total allocated/unallocated, baseline |
| `GET` | `/api/salary-profile` | Employer, monthly salary, payday |
| `PUT` | `/api/salary-profile` | Create/update salary profile |
| `GET` | `/api/pay-cycles` | Pay-cycle list/current cycle |
| `GET` | `/api/pay-cycles/current` | Next/current split run |
| `GET` | `/api/split-executions` | Execution history |
| `GET` | `/api/split-executions/:id` | Execution details and allocations |
| `GET` | `/api/split-allocations` | Allocation list with filters |
| `GET` | `/api/onboarding/status` | Optional aggregate: email, KYC, salary profile, wallet, beneficiary, rule, virtual account |

### 5.4 P2 — settings, notifications, analytics, security

| Method | Proposed path | Purpose |
|---|---|---|
| `POST` | `/api/auth/forgot-password` | Request reset; generic response to avoid enumeration |
| `POST` | `/api/auth/reset-password` | Consume token/code + new password; revoke sessions as policy requires |
| `POST` | `/api/auth/change-password` | Current + new password; authenticate |
| `GET` | `/api/auth/sessions` | Active devices/sessions |
| `DELETE` | `/api/auth/sessions/:id` | Revoke one session |
| `DELETE` | `/api/auth/sessions` | Revoke all other sessions |
| `GET` | `/api/users/me/notification-preferences` | Push/SMS/email preferences |
| `PATCH` | `/api/users/me/notification-preferences` | Update preferences |
| `GET` | `/api/analytics/summary` | Range-based allocation and split series |
| `POST` | `/api/transfers` | Send to beneficiary; `requireFinancialKyc`, idempotency, Paystack recipient/transfer integration |
| `GET` | `/api/transfers/:id` | Transfer status |

### 5.5 Admin — deferred

Minimum admin work if the admin design is in scope:

- Admin-only middleware/guard and an admin creation/promotion path.
- `GET /api/admin/metrics`
- `GET /api/admin/users`
- `GET /api/admin/users/:id`
- `PATCH /api/admin/users/:id/status`
- `GET /api/admin/payments`
- `GET /api/admin/settings`
- Audit-log read endpoint for admin actions.

Until these exist, do not build admin screens that show demo users, fake verification rates, or fake salary totals.

### 5.6 Design elements with no current backend support

These must be handled explicitly rather than faked:

| Design element | Problem | Recommended handling |
|---|---|---|
| In-app BVN/NIN entry and OTP | Backend delegates identity to Didit and rejects/ignores client identity data | Use Didit's hosted flow; show a redirect/return screen. Do not collect BVN/NIN in our UI. |
| Liveness selfie capture | Didit owns capture and verification | Same as above. |
| Multiple named wallets | Current `Wallet` is one per user | Extend schema (recommended) or collapse to one wallet. |
| Wallet categories, targets, accent colors | Not in `Wallet` | Add fields before building the create/edit UI. |
| Wallet balance and move-back | No balance column or move endpoint | Ledger-backed read/move endpoints. |
| Salary partition and next split run | No salary profile/cycle endpoints | Add salary profile and pay-cycle read models. |
| Split conditions and execution modes | Not in `SplitRule` | Add condition/mode fields and validation. |
| Link debit card / link bank account | No card/bank linking backend; card capture would add PCI scope | Do not implement. Replace with Paystack dedicated-account funding instructions. |
| Forgot/reset password | No endpoints | Add endpoints first, or hide the links. |
| Change password | No endpoint | Add endpoint first. |
| Notification preferences | No fields/endpoint | Add schema + endpoint first. |
| Device management | Session metadata missing | Add metadata and endpoints first. |
| 2FA and biometrics settings | No backend support | Omit or show honest unavailable state. |
| Tier 1/Tier 2 labels | No tier model | Show real KYC status instead, or add a tier model. |
| `@handle`, `USER0842196`, avatars | Not in `User` | Use email/user id/initials, or add profile fields. |
| Invoices | No model, no endpoint, no screen content | Omit until defined. |
| Social login (Google/Facebook/Apple) | No OAuth backend | Omit or disable with a clear unavailable state; do not fake login. |
| App Store/Google Play links | No URLs | Omit/disable until links exist. |
| Admin data | No admin APIs/guard | Defer. |

### 5.7 New endpoint contract conventions

For consistency with the existing backend:

- Return the existing `{status, message?, data?, code?, errors?}` envelope.
- Use Zod validation with strict objects for identity-sensitive routes; user identity always comes from `req.auth`.
- Use `requireFinancialKyc` on every money-moving route.
- Use idempotency for transfers, wallet moves, and virtual-account creation.
- Serialize money as integer kobo, preferably as a string if a value can exceed JavaScript's safe integer range.
- Serialize dates as ISO 8601 strings.
- Never return provider secrets, raw provider payloads, or plaintext BVN/NIN.
- Paginate with a cursor or explicit page/limit; include a stable `nextCursor`.
- Return `404` for another user's resource rather than revealing its existence.
- Add indexes for user-scoped list queries (`userId`, `createdAt`, `status`).

---

## 6. Assets and design system

### 6.1 Image assets

These are unique image fill hashes found in the decoded scene graph. Export them from Figma at 2x, give them semantic filenames, and optimize them before shipping. Do not hotlink Figma.

| Hash | Figma name | Used by | Recommended use |
|---|---|---|---|
| `1c4fe4f1275d092514e0fcbc598cb9c355bdf3ef` | `upscale_image [Upscaled]` | Mobile onboarding/KYC/home; web user flow | Success illustration (135×145) |
| `a8a60f1ff9585af07e782fbd14a4aefddb693711` | `upscale_image [Upscaled]` | Mobile onboarding/KYC/home/wallet; web | Success illustration variant (144×144) |
| `40a954f57a51b2920184030c73411d40b42dc291` | `neom-eNIGxtOdB10-unsplash (2)` | Mobile KYC | Identity upload cover (358×200) |
| `7d19d4d615503a02377bbb9b0465f1be76f0661c` | `image` | Mobile KYC | Liveness/selfie reference (272×433) |
| `a698da5ea4c47e7a92bfb3a853818cbf13e36b97` | `Ellipse 3257`, `Ellipse 3` | Mobile home/profile | Demo avatar (40/50/100) |
| `3ae1390ddc6014b64f36c2c4fc957200cfba3b30` | `Yellow Woodgrain Waves` | Mobile wallet/rules/setup; web modals | Modal/sheet header texture (390×48–121; 678×48–120) |
| `92c45cd56589fcd98207de7eae8575ac9d2260dd` | `Ellipse 3` | Mobile profile | Demo avatar (100×100) |
| `9f123aa69e973b4fce88ff12ce740c4af253e77d` | orange gradient source | Mobile home; web | Decorative card art (24×30; 38×48) |
| `5a514981e0059fa082ca72f36e2016a256c7e215` | `upscale_image [Upscaled]` | Mobile home; web | Bank/card art (24×30; 38×48; 144×144) |
| `0c29201f27793f30ffda42327ee545e3991f4032` | portrait description | Web user flow/admin | Demo avatar (23/45/80/79) |
| `f6a1d96db609e5ecff2f32b5abe4bd8d1219e2b0` | `Noise` | Web landing/profile | Card noise texture (564×354; 62×39) |
| `890148636ac66fa422bb7bdbf53059bd1b709651` | `image` | Web user flow | 1200×900 marketing/dashboard image; verify before use |
| `becebbe800c8702d13cbb4148bcd63aaf450453d` | `Selfie preview` | Web KYC | Selfie preview (704×329) |
| `2cd9a190ad4915ae8f7252bd639630c8666b264c` | `image` | Web admin | Admin stock image (1200×900); defer |
| `c2c2bc2825bad37fe7b2bc3e6ad6c300c4534c17` | `Background` | Landing/web mockup | MacBook background (4096×3072; 1597×1198) |
| `905aeb719d1e96657d6c678f79d093c96047ebab` | `MacBook-16-Pro` | Landing/web mockup | MacBook body (2589×1572; 1009×613) |
| `abd5a36ed12733cb42e631a06193bac85f5412d4` | `Change-This` | Landing/web mockup | MacBook screen content (1670×1437; 651×560) |
| `010f816df52feb3e15c2b451ca283381eb12aa8d` | `Platform` | Landing/web mockup | MacBook platform (4096×955; 1597×372) |
| `e805b1d40f13291b1c2c9f0e7354cff777920f53` | `istock-photo-1783507480` | Admin login | Admin side image (690×807); defer |
| `b3c43da8c7f4831e2d698c68411ee9e4a0c54627` | `Rectangle 1442/1443` | Internal only canvas | Do not ship |

Asset policy:

- Use `next/image` for content images; provide width/height and `sizes`.
- Prefer AVIF/WebP; keep PNG for illustrations with transparency if needed.
- Decorative textures should use `alt=""`; meaningful illustrations need alt text.
- Demo portraits from Figma must not be presented as the signed-in user's real avatar. Use initials or a neutral avatar when no real avatar exists.
- Bank card art must not imply a real card is linked. Use it only as decoration or omit.
- The landing MacBook mockup is a composite; if exported as separate layers, compose with CSS, not a single flattened screenshot, so it stays sharp.

### 6.2 Icons

Icon-like component names found in the scene graph include:

`home-2`, `arrow-left`, `arrow-right`, `arrow-down`, `arrow-up`, `arrow-square`, `nav-arrow-down`, `card`, `close-circle`, `x-close`, `Export icon`, `eye`, `eye-slash`, `Featured icon`, `Icon / Cancel`, `Icon with Text`, `Icon/circle-check`, `Icon/CheckCircle`, `logout`, `password-check`, `Transaction search`, `user`, `Tab / Outline Menu`, `Notification icon`, `Icon/ArrowLeft`, `Icon/CaretDown`, `Icon/Funnel`, `Icon/FunnelSimple`, `Icon/IdentificationCard`, `facebook`.

Recommended approach:

- Build a small local `components/icons` SVG set using `currentColor`, 20/24px sizes, and consistent 1.5–2px strokes.
- Do not use emoji or an icon font.
- Social provider marks (Google/Apple/Facebook) should be sourced as official brand SVGs if those buttons are retained. Since OAuth is unavailable, prefer omitting these buttons rather than shipping non-functional controls.
- Exact icon geometry cannot be verified without visual inspection; validate against exported frames in Stage 1.

### 6.3 Fonts and typography

Observed families (mobile): Inter (dominant), Sora (headings/labels), DM Sans, Arimo (large numbers), Lato, plus small imported-component families.
Observed families (web): Inter (dominant), DM Sans, Public Sans, Switzer, Arimo, Manrope, Poppins, Urbanist.

Recommended core:

- **Inter** — body, labels, inputs, tables.
- **Sora** — headings, section titles, prominent numbers.
- Optional **DM Sans** and **Arimo** only if visual validation shows a meaningful difference. Avoid loading five font families.

Observed sizes: 10, 11, 12, 14, 16, 18, 20, 24, 32, 36px. Common line heights: 16, 20, 24, 28, 32px.

Suggested scale:

| Token | Size / line height | Use |
|---|---|---|
| `text-caption` | 10–11 / 14 | Metadata, timestamps |
| `text-xs` | 12 / 16 | Helper text, table labels |
| `text-sm` | 14 / 20 | Body, inputs, buttons |
| `text-md` | 16 / 24 | Emphasized body, card titles |
| `text-lg` | 18 / 28 | Section titles |
| `text-xl` | 20 / 28 | Page subtitles |
| `text-2xl` | 24 / 32 | Page titles |
| `text-display` | 32–36 / 40–44 | Large balances/hero numbers |

Use `font-variant-numeric: tabular-nums` for money and tables. Do not use 10px text for critical actions; preserve readability and tap targets.

### 6.4 Colors

Most frequent solid colors in the decoded designs:

- Neutrals: `#FFFFFF`, `#F7F7F7`, `#EDEDED`, `#E4E4E4`, `#E3E8EF`, `#CDD5DF`, `#9E9E9E`, `#697586`, `#667085`, `#555653`, `#464646`, `#344054`, `#272727`, `#171918`, `#131927`, `#000000`.
- Brand red: `#B51726`, `#E21B2E`, `#CC1A2A`, `#FEF1F2`, `#FDE3E5`.
- Information blue: `#075DB2`, `#33A7F5`, `#45B0F6`, `#D6EDFD`.
- Success green: `#447604`, `#EEF5F0`, `#11B01E`, `#0F9523`.
- Additional accents: `#4E61F6`, `#43DFDC`, `#FAF9F6`.

Semantic tokens adopted in Stage 1 (from the decoded Figma variable collections):

```text
--color-primary: #0F324A        /* Primary 850 — brand ink */
--color-action: #33A7F5         /* Primary 500 — canonical app button */
--color-action-hover: #2986C4   /* Primary 600 */
--color-action-active: #1F6493  /* Primary 700 */
--color-action-soft: #EBF6FE    /* Primary 50 */
--color-primary-100: #D6EDFD    /* secondary button border */
--color-ink: #131927
--color-ink-secondary: #344054
--color-ink-muted: #697586
--color-border: #E3E8EF
--color-border-strong: #CDD5DF
--color-field-border: #EDEDED
--color-surface: #FFFFFF
--color-surface-muted: #F7F7F7
--color-success: #43B75D
--color-success-soft: #EEF5F0
--color-warning: #FFAA00
--color-warning-soft: #FEF0C7
--color-error: #EE443F
--color-error-soft: #F7EDED
--color-info: #0095FF
--color-info-soft: #E6F4FF
--color-brand-red: #B51726      /* destructive/brand accent only */
```

`Primary 850` is the brand ink used by titles; `Primary 500` is the action blue used by the canonical 358×50 mobile buttons. Brand red (`#B51726` / `#E21B2E`) is reserved for destructive/brand accents, not primary actions. The full blue and grey scales live in `app/globals.css`.

### 6.5 Radii and spacing

Most common radii: 12px and 20px; also 4, 8, 10, 16, 24, 28, 32, 40, 100px.

Suggested radius scale:

```text
--radius-xs: 4px
--radius-sm: 8px
--radius-md: 12px
--radius-lg: 16px
--radius-xl: 20px
--radius-2xl: 24px
--radius-pill: 100px
```

Use a 4px spacing base (4, 8, 12, 16, 20, 24, 32, 40, 48, 64). Figma exposes `Spacing/2`, `Spacing/3`, and `Spacing System/radius-*` tokens; map those to CSS variables rather than scattering magic numbers.

### 6.6 Asset and token reuse rules

- Define tokens once in `app/globals.css` under `@theme inline`; consume them through Tailwind utilities or CSS variables.
- Do not copy inline hex values from Figma frames into dozens of components.
- Keep illustration/asset paths semantic: `public/assets/onboarding/success.png`, `public/assets/kyc/liveness.png`, etc.
- Optimize before committing; keep original exports out of `public/` if they are large.
- Use the Figma frame dimensions for layout guidance, not hard-coded page widths. The app must remain responsive.

---

## 7. Frontend architecture decisions

### 7.1 Rendering and session

- Use the Next.js App Router with Server Components by default and Client Components only for interactivity.
- Keep the backend as the source of truth for identity. Never accept a user id from the browser for authorization.
- The session cookie is HTTP-only and database-backed. Never read it in client JavaScript, never copy it to `localStorage`, `sessionStorage`, or a JS-readable cookie.
- All browser requests to authenticated backend routes use `credentials: "include"`.
- For server-side page loads, read the cookie with `cookies()` and forward it as a `Cookie` header to the backend. Use a narrow Data Access Layer (`lib/server/session.ts`) that returns only the fields the UI needs.
- With `cacheComponents: true`, session reads are request-time. Put them behind a `<Suspense>` boundary and use the installed Next.js patterns (`use cache: private` where appropriate) so the rest of the page can prerender. Do not cache authenticated user data globally.
- Auth guard options:
  - **Recommended for local/same-site deployment:** server-side guard in `(app)/layout.tsx` calls `/api/auth/me` with the forwarded cookie and redirects on `401`.
  - **Fallback:** if the production frontend and API are on different sites and the cookie is not visible to the Next.js server, use a same-origin rewrite/BFF or a client-side `/me` guard. Decide the deployment topology before Stage 1.
- Never log cookies, session tokens, BVN/NIN, or provider payloads.

### 7.2 Data layer

Create two small clients with shared types:

- `lib/api/browser.ts` — `fetch` wrapper for Client Components. Always `credentials: "include"`, JSON headers, timeout, error normalization.
- `lib/api/server.ts` — server-only wrapper that accepts a `Cookie` header and uses `cache: "no-store"` for session data.

Do not add a data-fetching library in Stage 1. Use native `fetch`, React state, and small hooks. Add a library only if the number of list/detail screens makes caching and invalidation demonstrably painful.

Suggested normalized error type:

```ts
type ApiError = {
  status: number;
  code?: string;
  message: string;
  fieldErrors?: Record<string, string>;
};
```

### 7.3 Forms and validation

- Use native HTML form semantics and the backend's validation rules as the source of truth.
- Client-side checks are for UX only; always render backend `errors[]` next to fields.
- Password registration requires at least 12 characters and at most 128.
- Email verification requires exactly six digits.
- Phone number is optional at registration but required by the virtual-account endpoint; prompt for it before requesting an account.
- Do not implement card number/CVV/PIN forms. That would add PCI scope without a backend.
- Disable submit while pending; prevent double submission; preserve entered values on validation errors; never clear a form on a network error.

### 7.4 State and caching

- Keep server data in the component that needs it; avoid a global store in Stage 1.
- Use a session context/provider for the current user so the shell and profile do not duplicate `/me` calls.
- Revalidate after mutations by refetching the affected list/detail or calling `router.refresh()` where appropriate.
- Use optimistic UI only for reversible, low-risk actions (mark notification read, toggle a preference). Never optimistically show a wallet balance, transfer success, or KYC approval.
- Use request cancellation for search/filter changes.

### 7.5 Money and dates

- Store and transport money as integer kobo. Do not use floats for arithmetic.
- Backend fields named `amountKobo` must be formatted at the edge:
  `₦` + `Intl.NumberFormat("en-NG").format(kobo / 100)`.
- If an endpoint returns kobo as a string, parse to `BigInt` or a safe integer before formatting; never lose precision.
- Use `Intl.DateTimeFormat` with `en-NG` and a consistent timezone policy (display local time; include the date context in details).
- Mask account numbers in lists and show full numbers only in authorized detail views.
- Use `—` or an explicit empty state when a value is unavailable. Never seed `₦850,000`, `72%`, or `4 Target Pockets` from the design mock.

### 7.6 Loading, empty, pending, failed, success

Build shared state primitives in Stage 1:

- `Skeleton` for initial loads.
- `EmptyState` with a real explanation and a next action.
- `ErrorState` with retry and a safe message.
- `PendingState` for provider/payment processing; explain that the result may take time.
- `SuccessState` only when the backend status is terminal-success.
- Inline field errors and a toast/live region for form-level errors.

Rules:

- Do not show a spinner forever. After a timeout, show retry and a support path.
- Poll KYC status with backoff and stop on terminal states.
- Poll virtual-account assignment only while `PENDING`; stop on `ACTIVE`/`FAILED`.
- Show `IN_REVIEW`/`PROCESSING` as pending, not failed.
- Do not show an empty state until the backend has confirmed an empty list. A failed request is an error, not "no transactions".

### 7.7 Security

- HTTP-only database-backed session cookie only. No tokens in JS-readable storage.
- `credentials: "include"` on every authenticated request.
- Backend remains the authorization boundary; frontend guards are UX only.
- Email verification and KYC remain separate states.
- No money-moving action without a backend eligibility check (`requireFinancialKyc`).
- CSRF: `SameSite=Lax` covers most cross-site cases; for production, add an Origin/Referer check on state-changing backend routes and keep JSON content-type requirements.
- Do not expose BVN/NIN in logs, analytics, or error messages.
- Do not store card data.
- Use `rel="noopener noreferrer"` for external links.
- Add `noindex` metadata to authenticated and onboarding routes; keep the landing page indexable.
- Avoid third-party analytics until a privacy review is done.

### 7.8 Accessibility and responsive behavior

- Semantic landmarks (`header`, `nav`, `main`, `section`), one `h1` per page.
- Labels for every input; no placeholder-only labels.
- Visible focus rings; keyboard-operable menus/modals; Escape closes; focus trap in sheets/modals; restore focus on close.
- Minimum 44×44px tap targets on mobile.
- `aria-live="polite"` for async status updates and toasts.
- Respect `prefers-reduced-motion`.
- Do not rely on color alone for status; include text.
- Test at 390px, 768px, 1024px, and 1440px; check horizontal overflow and long account names.
- Large numbers should wrap or shrink gracefully; do not let `₦1,610,000` overflow a card.

### 7.9 Dependencies

Start with no new runtime dependencies beyond Next/React/Tailwind. Add only if justified:

- No state library for Stage 1.
- No form library until forms become repetitive; native forms plus a small helper may be enough.
- No icon package if a local SVG set covers the needed icons.
- No chart library until analytics is implemented; the home chart can use a lightweight local SVG or be an honest empty state until data exists.
- If a chart library is added later, justify bundle size and accessibility.

---

## 8. Recommended implementation order

Each stage must end with `pnpm lint`, `pnpm build`, and the listed functional checks. Do not start the next stage until the current stage passes.

### Stage 0 — Audit and plan (this document)

Deliverables:

- Screen inventory.
- Route map.
- API map.
- Missing endpoint/schema list.
- Asset/design-token inventory.
- Implementation order and environment fixes.

No product code changes.

### Stage 1 — Foundation, design system, landing, auth

Frontend:

- Environment configuration (`NEXT_PUBLIC_API_BASE_URL`).
- Design tokens, fonts (Inter/Sora), global styles, reset, focus styles.
- Shared primitives: Button, Input, PasswordInput, OTPInput, Select, Checkbox, Modal/Sheet, Toast, Skeleton, EmptyState, ErrorState, Money, Date, Avatar/initial fallback.
- Marketing landing page from L01; only real links.
- Auth layout and pages: `/login`, `/register`, `/verify-email`, `/welcome`.
- Session provider/guard, logout, redirect handling.
- Error normalization and `credentials: "include"` API client.
- Forgot/reset password: add backend endpoints first or hide the links.

Backend prerequisites:

- `FRONTEND_URL=http://localhost:3000`.
- Optional: password reset endpoints.
- No schema change required for auth.

Gate:

- Register → OTP verify → login/auto-login → `/welcome` works against the real backend.
- Cookie is HTTP-only; no token in storage.
- Authenticated `/me` restores the session; logout clears it.
- Invalid credentials, expired code, resend cooldown, and email-delivery failure are handled honestly.
- Landing and auth screens match the Figma hierarchy at 390px and 1440px.
- `pnpm lint` and `pnpm build` pass.

### Stage 2 — KYC and onboarding gate

Frontend:

- `/onboarding/kyc`: profile summary, KYC status, start button.
- `/onboarding/kyc/result`: return/callback page, polling, verified/pending/rejected/failed states.
- Didit redirect handling; no in-app BVN/NIN/selfie capture.
- Onboarding progress component using real email/KYC/virtual-account states.
- `/welcome` continues to KYC or dashboard based on real status.
- Profile basics: show real name/email/phone; collect phone only if `PATCH /users/me` exists.

Backend prerequisites:

- `PATCH /api/users/me` for phone/profile (if collecting profile basics).
- `DIDIT_CALLBACK_URL` set to the frontend result route (or documented Didit default).
- No new KYC endpoint is required for the hosted flow.

Gate:

- Start KYC for a real test user; receive `verificationUrl`; complete or simulate the Didit return; poll status.
- `409` already verified and `502` provider error are handled.
- A verified user can request a virtual account; an unverified user gets the correct gate message.
- No BVN/NIN is collected or logged by the frontend.

### Stage 3 — Accounts, dashboard read model, history, notifications

Frontend:

- App shell: mobile bottom nav, desktop sidebar/top bar, responsive content.
- `/home`: populated, empty, and onboarding-overlay states.
- `/notifications`: All/Unread/Read, day grouping, mark read/read all.
- `/history`: list, filters, empty, details/receipt.
- `/profile/account`: virtual account/account details.
- CSV export from a real transaction list (client-side download).

Backend prerequisites:

- P0 endpoints: `PATCH /users/me`, dashboard summary, collection account/balance, transactions, notifications.
- Seed/test data created through real backend operations, not hard-coded frontend fixtures.

Gate:

- Dashboard values come from the backend; missing fields render as unavailable, not mock values.
- History filters/pagination/export work with real records.
- Notifications read state persists after refresh.
- Empty states only appear for confirmed empty responses.
- No fake balances or chart series.

### Stage 4 — Wallets and beneficiaries

Frontend:

- `/wallets`: list, empty, create, details, activity, actions.
- `/beneficiaries`: list, empty, add, details, transfer history.
- Destination tabs on mobile; wallet/beneficiary tables on desktop.
- Create/edit forms with validation and real bank/account resolution.

Backend prerequisites:

- Multi-wallet schema migration and ledger mapping.
- Wallet CRUD, balances, activity, move.
- Beneficiary CRUD, bank list, account-name resolution, activity.

Gate:

- Create/edit/close wallets and beneficiaries; balances and activity match the ledger.
- Deleting a wallet/beneficiary with history is blocked or soft-closed, not destructive.
- Account numbers are masked in lists; full details only in detail views.
- No "move" action unless the backend confirms the ledger transaction.

### Stage 5 — Split rules, salary profile, setup checklist

Frontend:

- `/split-rules`: list, filters, details, create/edit, activate/pause, delete.
- Wallet/beneficiary pickers.
- Allocation progress and salary partition summary.
- `/onboarding/setup`: income → wallet → beneficiary → rule → complete.
- Setup progress derived from real resources.

Backend prerequisites:

- Salary profile endpoints/model fields.
- Split-rule CRUD and summary; condition/mode/wallet fields.
- Pay cycles, split executions, allocations.
- Onboarding status aggregate (optional but useful).

Gate:

- Create a salary profile; create wallet/beneficiary/rule; complete setup.
- Pause/activate changes allocation progress.
- Rules with history cannot be destructively deleted.
- Split execution/allocations display only real backend states.

### Stage 6 — Profile, security, preferences, analytics

Frontend:

- `/profile`, `/profile/account/edit`, `/profile/notifications`, `/profile/security/password`, `/profile/security/devices`.
- Analytics page with real range-based data or an honest empty state.
- Hide or mark unavailable: 2FA, biometrics, delete account, avatar upload, social login, card linking.

Backend prerequisites:

- Profile update, password change/reset, sessions/devices, notification preferences, analytics.
- Avatar upload only if a storage design exists.

Gate:

- Profile updates persist and are reflected in the shell.
- Password change follows the backend's session policy.
- Device revocation works and cannot revoke another user's session.
- Analytics reconcile with transaction/ledger data.

### Stage 7 — Desktop parity, landing polish, admin decision, release hardening

Frontend:

- Desktop 1440 layouts for every implemented screen; tablet breakpoints.
- Landing page final composition and asset optimization.
- 404/500/error boundaries, loading skeletons, reduced-motion support.
- Accessibility pass, keyboard/focus audit, contrast check.
- SEO metadata for landing; `noindex` for app/auth/admin.
- Performance pass: image sizes, font loading, bundle review.

Admin:

- Only if the backend admin module and role guard are approved and implemented. Otherwise mark admin out of scope in the release notes.

Gate:

- 390/768/1024/1440 visual checks.
- Keyboard-only auth, KYC, and primary dashboard flows.
- No horizontal scroll; no clipped amounts.
- `pnpm lint`, `pnpm build`, and backend tests pass.
- No fake data, dead links, or unimplemented controls presented as working.

---

## 9. Environment and configuration changes

| File | Change | Reason |
|---|---|---|
| `backend/.env` | `FRONTEND_URL=http://localhost:3000` | Match the actual Next.js origin for credentialed CORS. |
| `backend/.env.example` | `FRONTEND_URL=http://localhost:3000` | Keep local setup consistent. |
| `frontend/paysplit/.env.local` | `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000` | Browser API base. Do not commit secrets. |
| `frontend/paysplit/.env.local` | `API_BASE_URL=http://localhost:4000` | Optional server-side base. |
| `backend/.env` | `DIDIT_CALLBACK_URL=http://localhost:3000/onboarding/kyc/result` | Return users to the KYC result page after Didit. Verify the Didit workflow accepts this URL. |
| `backend/src/config/env.ts` | Consider changing `DEFAULT_FRONTEND_URL` from `http://localhost:5173` to `http://localhost:3000` | Prevent a missing `.env` from silently misconfiguring local CORS. This is optional if the `.env` file is always present. |

Production notes:

- Use HTTPS for both frontend and API.
- If the frontend and API are on different sites, decide between a shared parent cookie domain (`COOKIE_DOMAIN`) and a same-origin rewrite/BFF. `SameSite=Lax` will not send cookies on cross-site subresource requests.
- Keep `COOKIE_SECURE=true` in production.
- Do not enable a wildcard CORS origin to work around cookie issues.
- Set the API base URL explicitly per environment; do not infer it from `window.location` in production.

---

## 10. Risks and open questions

1. **Backend scope is the largest risk.** Without backend expansion, most of the Figma app cannot be implemented truthfully. Confirm early.
2. **Wallet schema mismatch is a hard blocker.** The design assumes many wallets; Prisma assumes one. Decide before Stage 4.
3. **KYC design mismatch.** The design shows in-app BVN/NIN/liveness; the backend uses Didit's hosted flow. Building the design literally would collect sensitive data the backend does not accept and may violate the intended security model.
4. **No visual verification.** The model cannot inspect screenshots. Stage 1 needs exported frame images and a visual review loop. Do not claim pixel-perfect completion from metadata alone.
5. **Font/asset availability.** `next/font/google` needs font files at build time; verify the build environment or self-host. Figma image exports must be obtained before UI work.
6. **Duplicate/inconsistent mock data.** The Figma frames contain many numbers and names that do not agree. Treat them as visual examples, not business rules.
7. **Desktop/mobile content differences.** The desktop design includes tables, invoices, admin, and denser analytics. Map only real domains; do not invent invoice/admin data.
8. **Session topology.** Server-side auth guarding assumes the Next.js server can read the backend cookie. Confirm the deployment model (same host, shared cookie domain, or BFF).
9. **Password reset and settings.** These are visible in Figma but absent in the backend. Hiding them is a design deviation; adding them is backend work.
10. **No real avatar/upload.** Use initials until a storage-backed avatar feature exists.

---

## 11. Stage 0 exit checklist

- [x] Frontend structure and dependencies inspected.
- [x] Installed Next.js documentation reviewed for App Router, server/client components, data fetching, mutations, route handlers, authentication, and Cache Components.
- [x] Backend routes, controllers, validation, middleware, Prisma models, and payment/KYC behavior inspected.
- [x] Figma mobile, desktop, admin, and landing scene graphs decoded.
- [x] Screen inventory produced.
- [x] Route map produced.
- [x] API map produced.
- [x] Missing backend endpoints and schema gaps listed.
- [x] Asset and design-token inventory produced.
- [x] Implementation order and stage gates defined.
- [x] `FRONTEND_URL` mismatch documented with the correct local fix.
- [x] No product code changed in Stage 0.
- [ ] Stage 1 approval and backend-scope decision.
