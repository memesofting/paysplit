# PaySplit — staged frontend implementation

## Project context

Repository: `https://github.com/memesofting/paysplit`

Figma file: `https://www.figma.com/design/QRp6d3YMoaKT7iHCs0ss6W/PaySplit--Copy-?m=auto&t=QJM4Tmg2w0LFEYk2-1`

Frontend directory: `frontend/paysplit/`

Backend directory: `backend/`

Implement the PaySplit frontend using the supplied Figma design as the visual source of truth. Work through the stages below sequentially. Do not attempt to implement everything in one pass.

The product allows users to receive salary into a collection account and allocate it to savings and beneficiaries through configurable split rules. Users must verify their email and complete KYC before money-moving operations.

## Non-negotiable implementation rules

1. **Inspect before changing.**
   - Read the root repository structure and the frontend `AGENTS.md`.
   - Read the installed Next.js documentation relevant to the version in this project before using framework APIs.
   - Inspect the backend routes, controllers, validation schemas, response structures and Prisma models before integrating an API.
   - Preserve the existing backend architecture and working integrations.

2. **Follow Figma.**
   - Use the supplied Figma file and its actual frames, components, colors, typography, spacing, illustrations, icons and interactions.
   - Do not invent a new visual direction.
   - Reuse exact supplied assets. Do not replace illustrations or logos with emoji, generic stock images or unrelated icons.
   - If Figma MCP is available, retrieve design context and asset download instructions for each screen before implementation. If it is unavailable, do not invent missing assets or claim pixel-perfect verification.
   - Main mobile frames are approximately 390 × 844. The desktop landing page is approximately 1440 × 939.
   - Make the layouts responsive while preserving the original design hierarchy.

3. **Build real functionality.**
   - No fake authentication, fake KYC approval, fake payments, fake balances or fabricated transaction history.
   - Do not hardcode a successful API response to make a screen look complete.
   - If an endpoint does not exist, identify that dependency and implement the required backend functionality in a separate, clearly scoped change before connecting the screen.
   - Use honest loading, empty, pending, failed and success states.

4. **Preserve security.**
   - The backend uses database-backed HTTP-only session cookies.
   - Do not store session tokens in localStorage, sessionStorage or JavaScript-accessible cookies.
   - All authenticated browser requests must use `credentials: "include"`.
   - Never expose provider credentials, verification codes, raw webhook payloads or sensitive KYC information in the browser.
   - Derive the user identity from the authenticated backend session, never from a client-supplied user ID.
   - Keep email verification and KYC as separate states.
   - Do not allow money-moving actions unless the backend confirms the user's eligibility.

5. **Keep changes staged.**
   - Do not start the next stage until the current stage builds and its tests pass.
   - Avoid unnecessary dependency additions.
   - Do not rewrite working backend modules merely to fit a frontend preference.
   - Do not remove or overwrite existing user work.
   - Explain important architectural choices in the completion report.

---

# Existing backend contract

The backend is an Express 5 + TypeScript modular monolith using PostgreSQL and Prisma 7.

Base URL during local development: `http://localhost:4000`

Existing authentication endpoints:

- `POST /api/auth/register`
- `POST /api/auth/verify-email`
- `POST /api/auth/resend-verification`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

Email verification request:

`POST /api/auth/verify-email`

Request body:

```json
{
  "email": "user@example.com",
  "code": "123456"
}
```

Resend request:

`POST /api/auth/resend-verification`

```json
{
  "email": "user@example.com"
}
```

Login request:

```json
{
  "email": "user@example.com",
  "password": "user-password"
}
```

Authentication uses an HTTP-only session cookie. The frontend must send credentialed requests.

Existing KYC endpoints:

- `POST /api/kyc/start`
- `GET /api/kyc/status`

`POST /api/kyc/start` returns a hosted verification URL. The frontend should open or redirect to that URL and retrieve the actual status from the backend.

Existing collection-account endpoints:

- `POST /api/payments/virtual-account`
- `GET /api/payments/virtual-account`

The current implementation uses Paystack. The account request requires authenticated access, verified email and verified KYC. Account status can be pending, active or failed.

**Important:** The Paystack dedicated-account feature has not been enabled for the merchant account. Do not assume a successful account assignment. Do not switch payment providers or implement outgoing transfers in these frontend stages. Payment-provider migration is deferred.

The Prisma schema already contains models for wallets, beneficiaries, split rules, pay cycles, split executions, allocations, payments, transfers, ledger entries, notifications and audit logs.

However, several of those models do not yet have corresponding application API routes. Do not mistake a database model for a working API.

---

# Stage 0 — Project audit and implementation plan

Before writing code:

1. Inspect the complete frontend structure and dependencies.
2. Inspect the backend route registrations, controllers, validation schemas and relevant Prisma models.
3. Identify the Figma screens and their relationships.
4. Create a screen-to-route map.
5. Create an API integration map showing:
   - Existing endpoint.
   - Expected request.
   - Actual response.
   - Authentication requirements.
   - Whether the endpoint needs to be implemented.
6. Identify missing backend capabilities required by the designs.
7. Identify all assets that need to be exported from Figma.
8. Identify any mismatch between the backend configuration and frontend development origin.

Important configuration issue: the backend `.env.example` currently uses `FRONTEND_URL=http://localhost:5173`, but Next.js normally uses port 3000. Ensure the local configuration is aligned with the actual frontend origin. Do not solve this by allowing every origin.

Do not implement the screens during this stage.

Deliver:
- Screen inventory.
- Route map.
- API map.
- Missing backend endpoint list.
- Asset list.
- Recommended implementation order.

---

# Stage 1 — Frontend foundation and design system

Implement the application foundation in `frontend/paysplit/`.

Requirements:

1. Establish a clean, maintainable Next.js App Router structure.
2. Configure application metadata and PaySplit branding.
3. Implement the Figma design tokens:
   - Primary color: `#0F324A`.
   - Supporting blue palette and neutral colors from the Figma style guide.
   - Typography and font weights.
   - Border radii.
   - Shadows.
   - Spacing scale.
   - Button sizes and variants.
   - Input sizes and states.
4. Create reusable components:
   - Brand/logo.
   - Primary and secondary buttons.
   - Text inputs.
   - Password input with visibility toggle.
   - Form labels and validation messages.
   - Cards.
   - Modal/dialog.
   - Status indicators.
   - Loading indicators.
   - Empty states.
   - Toast/notification feedback.
5. Establish consistent responsive breakpoints.
6. Create a typed API client.
7. Create a central API configuration using a public frontend environment variable for the backend base URL.
8. Ensure the API client supports credentialed requests and consistent error handling.
9. Do not expose private backend environment variables to the client.
10. Add route-level loading and error boundaries where appropriate.

Do not create fake screens or dummy API data in this stage.

Acceptance criteria:
- Frontend starts successfully.
- Production build succeeds.
- Design tokens and reusable components are established.
- TypeScript has no errors.
- Existing backend code remains unchanged.

---

# Stage 2 — Public landing page

Figma reference:
- Web App design page.
- Landing Page frame: `6012:24297`.

Implement the desktop landing page and its responsive mobile layout.

Include the actual Figma elements:
- Brand and navigation.
- Hero heading and supporting copy.
- Primary and secondary actions.
- Decorative graphics and payment-card imagery.
- Remaining visible landing-page sections and footer, where present in the design.

Interactions:
- Login action navigates to login.
- Create account / primary signup action navigates to registration.
- Navigation links should work or scroll to their corresponding sections.
- Do not leave dead links.

Preserve the visual layout, colors, typography, artwork and spacing from Figma.

Acceptance criteria:
- Landing page visually follows Figma.
- Mobile and desktop layouts are usable.
- Navigation works.
- No placeholder Next.js content remains.

---

# Stage 3 — Registration, login and email verification

Figma references:
- Login modal / frame: `6016:25416`.
- Create Account mobile frame: `6127:2805`.
- OTP Verification mobile frame: `6127:3256`.
- Account Creation Success mobile frame: `6143:2143`.
- Also inspect the related desktop authentication overlays and their interactions.

Implement the complete authentication journey.

## Registration

Fields:
- First name.
- Last name.
- Email.
- Password.
- Any additional fields explicitly present in the design.

Use the backend's actual validation requirements. The current backend requires:
- Valid email.
- Password between 12 and 128 characters.
- First name.
- Last name.
- Optional phone number.

Submit to `POST /api/auth/register`.

The response contains the user and `verificationEmailDelivered`. It does not return the verification code.

After successful registration:
- Navigate to the verification screen.
- Carry the email address through navigation safely.
- Display the email address being verified.
- If email delivery failed, clearly explain that the user can request another code.

## Email verification

Implement the six-digit segmented OTP input.

Requirements:
- Accept numeric digits only.
- Move focus naturally between fields.
- Support paste of all six digits.
- Support backspace and keyboard navigation.
- Show an invalid-code error.
- Prevent repeated submissions while a request is pending.
- Provide resend functionality with a visible cooldown.
- Show success feedback when verification succeeds.

Call `POST /api/auth/verify-email` with `{ email, code }`.

Call `POST /api/auth/resend-verification` with `{ email }`.

The backend already enforces:
- Six-digit numeric codes.
- SHA-256 hash storage.
- Ten-minute expiry.
- Single-use verification.
- Previous-code invalidation.
- Resend cooldown and rate limiting.
- Development-only console logging.
- No plaintext code logging in production.

Do not implement verification logic in the frontend. Do not expose or display the actual code.

## Login

Implement:
- Email.
- Password.
- Password visibility toggle.
- Remember the visual design's spacing and states.
- Link to registration.
- Link to forgot password.

Submit to `POST /api/auth/login`.

On success, the backend sets an HTTP-only session cookie. Never attempt to read that cookie in JavaScript.

After login:
- Retrieve the current user using `GET /api/auth/me`.
- Determine whether the email is verified.
- Navigate to the correct next step.
- If the user is not verified, route them to email verification rather than treating them as fully onboarded.

Use `credentials: "include"` for all relevant API calls.

## Authentication state

Create a central authentication provider or equivalent state-management layer.

It should:
- Retrieve the current session on application startup.
- Expose loading, authenticated and unauthenticated states.
- Expose the current safe user profile.
- Support logout through `POST /api/auth/logout`.
- Clear client-side user state after logout.
- Handle expired or revoked sessions.
- Protect authenticated routes.

Acceptance criteria:
- Registration works against the real backend.
- Verification works with a real six-digit code.
- Resend works.
- Login establishes a real session.
- Refreshing the page preserves the session through the HTTP-only cookie.
- Logout invalidates the session.
- No token or verification code is stored in browser storage.

---

# Stage 4 — KYC onboarding

Figma references:
- KYC - Profile Basics: `6146:3479`.
- Complete KYC - Identity Verification: `6155:6115`.
- Identity Verification alternate frame: `6165:6834`.
- Complete KYC - Biometrics Liveness: `6166:8823`.
- KYC Successful: `6166:8980`.

Implement the full KYC onboarding experience.

The UI should guide users through:
1. Profile basics.
2. Identity verification.
3. Biometrics/liveness.
4. Verification pending.
5. Success or rejection.

Use the real Didit integration.

API:
- `POST /api/kyc/start`
- `GET /api/kyc/status`

Flow:
1. Check authenticated user state.
2. Check email verification.
3. Retrieve current KYC status.
4. If not started, allow the user to begin verification.
5. Call the start endpoint.
6. Open or redirect to the returned hosted verification URL.
7. When the user returns to PaySplit, retrieve status from the backend.
8. Display the actual status.

Handle all backend statuses:
- `NOT_STARTED`
- `PENDING`
- `PROCESSING`
- `IN_REVIEW`
- `VERIFIED`
- `REJECTED`
- `EXPIRED`
- `FAILED`

Important:
- Do not mark KYC verified based on a browser redirect.
- Only the backend's verified status is authoritative.
- Do not collect or store sensitive identity documents in frontend state unless explicitly required by the actual provider flow.
- Do not display provider secrets or internal references.
- Do not fabricate a successful KYC state.

Acceptance criteria:
- The user can start the real hosted verification.
- Returning from Didit refreshes status.
- Pending, rejected and failed states have clear UX.
- Money-moving actions remain blocked until backend eligibility checks pass.

---

# Stage 5 — Authenticated app shell and dashboard

Figma references:
- Homepage: `6291:8909`.
- Alternate Homepage: `6699:10460`.
- Notifications: `6579:13919`.
- Relevant navigation and dashboard overlays.

Implement the authenticated application shell.

Include:
- Header and brand.
- Navigation matching the design.
- User profile access.
- Notification access.
- Dashboard content.
- Responsive navigation for mobile.
- Appropriate active navigation states.

Dashboard should display actual backend data only.

The existing backend does not yet expose a complete dashboard-summary endpoint. Inspect the available endpoints and implement a minimal read-only dashboard API if necessary.

Potential dashboard data:
- Savings wallet balance.
- Incoming salary/payments.
- Recent activities.
- Active split rules.
- Collection account status.
- KYC status.
- Notifications.

Do not calculate financial balances from arbitrary frontend assumptions. Use ledger-backed or server-calculated values.

Until a real dashboard endpoint exists, use honest empty/loading states rather than fabricated balances.

Acceptance criteria:
- Protected dashboard routes require authentication.
- Dashboard data is server-backed.
- Navigation works.
- Layout follows the supplied design.
- Mobile and desktop layouts are responsive.

---

# Stage 6 — Wallet and collection account

Figma references:
- Wallet: `6330:11220`.
- Wallet Details: `6453:8588`.
- Income Salary Info: `6365:12847`.
- Account Details: `6389:17534` and `6572:11224`.

Implement wallet and incoming-salary account screens.

Distinguish clearly between:
1. PaySplit savings wallet.
2. External bank collection account used to receive salary.

The existing backend has:
- `GET /api/payments/virtual-account`
- `POST /api/payments/virtual-account`

The collection account endpoint currently uses Paystack and requires verified email and KYC.

Implement:
- Account status.
- Account number when available.
- Bank name.
- Account name.
- Currency.
- Pending state.
- Failed state.
- Not-assigned state.
- Retry behavior where the backend permits it.
- Copy account number interaction.
- Clear user guidance for receiving salary.

Do not show a successful account when the backend reports `PENDING`, `FAILED` or `NOT_ASSIGNED`.

Do not fake a salary deposit.

The payment-provider migration is intentionally deferred. Keep provider-specific code isolated in the API integration layer so a future provider change does not require redesigning the UI.

The savings wallet balance must come from a real backend balance endpoint. If that endpoint is not yet implemented, identify and implement the smallest secure backend read endpoint required by the screen.

Acceptance criteria:
- Collection account data comes from the real API.
- Savings wallet and collection account are visually and semantically distinct.
- Pending and failure states are accurate.
- No mock payment success is shown.

---

# Stage 7 — Beneficiaries and salary split rules

Figma references:
- Beneficiary: `6676:10078`.
- Beneficiary Details: `6490:15005`.
- Beneficiary Empty State: `6490:14702`.
- Add Beneficiary overlay: `6490:14826`.
- Split Rules: `6334:11769`.
- Salary Rules Details: `6501:16077`.
- Beneficiary selection overlay: `6579:12145`.
- Wallet selection overlay: `6579:12396`.
- Salary Partition frames: `6370:14948`, `6370:15517`, `6579:12554`.
- Income Salary Info: `6365:12847`.

Implement beneficiary management and salary allocation configuration.

## Beneficiaries

Build:
- Beneficiary list.
- Empty state.
- Add beneficiary flow.
- Beneficiary details.
- Edit or disable beneficiary where supported.
- Bank/account details form.
- Form validation and loading/error states.

The backend currently has a Beneficiary Prisma model but no beneficiary API routes.

Implement the required backend API before connecting the UI.

Requirements:
- Every beneficiary must belong to the authenticated user.
- Validate bank and account details server-side.
- Do not allow a user to access or modify another user's beneficiary.
- Never trust client-supplied ownership IDs.
- Do not claim an account name has been verified unless a real verification integration exists.

## Split rules

Build:
- Split rule list.
- Create rule.
- Edit rule.
- Rule details.
- Enable/disable rule.
- Priority/order controls.
- Destination selection.
- Fixed amount allocation.
- Percentage allocation.
- Savings wallet selection.
- Beneficiary selection.
- Salary partition summary.

The backend schema supports:
- `FIXED`
- `PERCENTAGE`
- `SAVINGS`
- `BENEFICIARY`
- `amountKobo`
- `percentageBasisPoints`
- `priority`
- `isActive`

Implement backend endpoints for the required operations.

Financial correctness:
- Store money in integer kobo.
- Store percentages in basis points.
- Never use floating-point arithmetic for financial allocation.
- Validate that percentages and fixed allocations follow the backend's defined allocation policy.
- Define deterministic priority and rounding behavior.
- Prevent duplicate or invalid rules.
- Preserve historical rule snapshots when rules change.

Do not execute real transfers in this stage. This stage configures rules only.

Acceptance criteria:
- Users can manage their own beneficiaries.
- Users can configure fixed and percentage rules.
- The server validates all rules.
- The UI reflects persisted backend state.
- No transfer is falsely represented as completed.

---

# Stage 8 — History, activities and transaction details

Figma references:
- History: `6279:7589`.
- History Empty State: `6325:10848`.
- History Details: `6325:10583` and `6495:15232`.
- All Activities: `6458:11111` and `6479:13090`.

Implement:
- Transaction/activity list.
- Empty state.
- Activity filters.
- Transaction details.
- Payment details.
- Split execution details where supported.
- Status labels.
- Amount formatting.
- Dates and timestamps.
- Receipt presentation or download where a real receipt endpoint exists.

Use real backend records.

The backend currently has Payment, LedgerTransaction, LedgerEntry, SplitExecution, SplitAllocation and Transfer models. Inspect which records can be safely exposed and implement read-only endpoints as needed.

Requirements:
- Scope every query to the authenticated user.
- Do not expose raw ledger internals unnecessarily.
- Use integer kobo on the server and format NGN in the frontend.
- Clearly distinguish pending, successful, failed and reversed transactions.
- Never present an incoming payment as successful based only on a browser redirect.
- Use pagination or another scalable retrieval method.

Acceptance criteria:
- History uses real records.
- Details correspond to the selected record.
- Empty and error states are accurate.
- Financial values are correctly formatted.

---

# Stage 9 — Profile, account settings and notifications

Figma references:
- Profile/settings: `6385:15867` and `6446:8139`.
- Notification Preference: `6389:16794`.
- Change Password: `6389:17022`.
- Device Management: `6389:17105`.
- Account Details: `6389:17534` and `6572:11224`.
- Notifications: `6579:13919`.

Implement:
- Profile overview.
- Personal/account details.
- Edit profile where supported.
- Notification preferences.
- In-app notification list.
- Mark notification read.
- Change password.
- Logout.
- Device management screen.

The backend already has a Notification model but no notification API routes. Implement the necessary authenticated endpoints.

For account details and profile editing, add only the fields and operations that are supported by the existing data model and product requirements.

For change password:
- Validate the current password.
- Validate the new password.
- Hash the new password server-side.
- Consider revoking other active sessions.
- Never return password hashes.

For device management:
- Inspect the current session model.
- Do not invent device-tracking capabilities.
- If the backend cannot safely support a feature, clearly mark it as unavailable or implement the required backend capability separately.

Acceptance criteria:
- Profile information is real.
- Notification state is persisted.
- Password changes use the backend.
- Logout works.
- Unsupported device actions are not falsely presented as functional.

---

# Stage 10 — Forgot password, reset password and final integration

Figma references:
- Forgot Password frames: `6565:9296` and `6565:9423`.
- Reset Password: `6565:9532`.

Implement the password recovery experience.

The current backend does not expose forgot-password or reset-password endpoints.

Implement a secure backend flow before connecting the UI:
- Request password reset.
- Generate a cryptographically secure, single-use token.
- Store only its hash.
- Enforce expiration.
- Invalidate previous unused tokens.
- Use generic responses to prevent account enumeration.
- Send reset emails using the existing Resend email service.
- Reset the password securely.
- Revoke existing sessions after successful reset.
- Never return the reset token from the API.
- Never log plaintext reset tokens in production.

Then connect the screens to the real API.

## Final responsive and quality pass

Review every implemented screen against the Figma file.

Verify:
- Desktop layout.
- Tablet layout.
- Mobile layout.
- Form validation.
- Keyboard interactions.
- Modal behavior.
- Loading and error states.
- Empty states.
- Session expiry.
- Navigation and browser refresh.
- Accessibility labels and focus behavior.
- Color contrast.
- Overflow and scrolling.
- Image and icon placement.
- No dead buttons or links.

Run:
- Frontend lint.
- Frontend TypeScript check.
- Frontend production build.
- Backend typecheck.
- Backend tests.
- Relevant frontend tests.

Do not claim a feature is complete if its backend endpoint is missing or untested.

---

# Required completion report after every stage

At the end of each stage, report:

1. What was implemented.
2. Files created or modified.
3. Backend endpoints used or added.
4. Tests and commands executed.
5. Test results.
6. Any known limitations.
7. Any Figma deviations and why they were necessary.
8. The exact next stage that is ready to begin.

Stop after completing the requested stage. Do not automatically proceed to the next stage.