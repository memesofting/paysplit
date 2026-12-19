# PaySplit frontend

The PaySplit web app, built with the Next.js App Router, React, TypeScript and
Tailwind CSS v4.

## Local setup

```bash
pnpm install
cp .env.example .env.local
pnpm dev
```

The app runs at [http://localhost:3000](http://localhost:3000). The backend
runs separately on [http://localhost:4000](http://localhost:4000); its
`FRONTEND_URL` must be `http://localhost:3000` so credentialed requests pass
CORS.

## Environment

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_BASE_URL` | Browser + server | Public backend origin (no trailing `/api`). The client appends route paths like `/api/auth/register`. |
| `API_BASE_URL` | Server only | Optional internal backend origin for server-side fetches. Falls back to `NEXT_PUBLIC_API_BASE_URL`. |

Never put secrets in a `NEXT_PUBLIC_*` variable. Session cookies are HTTP-only
and database-backed; the frontend never reads or stores session tokens in
JavaScript.

### Vercel (production)

Set the following in Vercel Project Settings > Environment Variables (Production):

```env
NEXT_PUBLIC_API_BASE_URL=https://your-render-backend.onrender.com
```

- Use the Render backend **origin only** (no trailing `/api`) — the frontend already prefixes routes with `/api/...`.
- `NEXT_PUBLIC_*` variables are inlined at build time. **Trigger a new Vercel deployment after adding or changing this variable.**
- Ensure the backend `FRONTEND_URL` is set to the deployed Vercel origin so credentialed (cookie) requests pass CORS.

## Scripts

```bash
pnpm dev    # development server
pnpm lint   # ESLint
pnpm build  # production build
pnpm start  # serve the production build
```

## Stage 1 foundation

- Figma-derived design tokens in `app/globals.css` (colors, typography,
  radii, shadows, spacing base and control dimensions).
- Reusable primitives in `components/ui/*` (buttons, inputs, password input,
  form field/error, card, dialog, status indicator, spinner, empty state,
  toast) and the brand mark in `components/brand/logo.tsx`.
- Typed, credentialed API client in `lib/api/*`:
  - `client.ts` for Client Components.
  - `server.ts` for Server Components and route handlers.
  - `core.ts` request runner with `apiGet`, `apiPost`, `apiPatch`, `apiPut`
    and `apiDelete` helpers.
  - Shared normalised `ApiError` with field errors.
- Auth input validation rules mirroring the backend zod schemas in
  `lib/validation/auth.ts`.
- Route-level `loading.tsx`, `error.tsx`, `global-error.tsx` and
  `not-found.tsx` boundaries.

Product screens, authentication flows and KYC/payment interactions are added in
later stages against real backend endpoints. No placeholder balances, payments
or verification states are rendered.
