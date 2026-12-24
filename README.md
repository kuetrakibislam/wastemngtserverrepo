# EcoCollect — Server API (Express 5 + Mongoose)

Backend for **EcoCollect**, a Smart Waste Collection & Recycling Platform built for Assignment 10 (CAT-0014). Every business API lives here under `/api/*`; identity (Better Auth) lives in the sibling Next.js client.

- **Runtime:** Node.js (ES modules), Express 5, Mongoose 9, Zod validation.
- **Auth:** Better Auth JWTs verified with `jose` against the remote JWKS; role and active status are reloaded from MongoDB on every request.
- **Payments:** Stripe Checkout, server-side verification, idempotent finalization, partial unique index allowing one `PAID` payment per request.
- **AI:** Google Gemini via `POST /api/ai/chat` (server-side key only).
- **Uploads:** Cloudinary → ImgBB → local-disk fallback chain.

> Live API: https://wastemngt-server.vercel.app (`GET /api/health`)
> Live frontend: https://wastemngt-client.vercel.app
> Full project docs (API reference, auth, database, deployment): in the workspace root `README.md` and `docs/` folder, and in the client repository.

## Quick start

```bash
npm install
cp .env.example .env   # fill MONGODB_URI and FRONTEND_URL; add optional Stripe/Gemini/upload keys
npm run dev            # http://localhost:5000
```

The Next.js client must be running on the origin configured in `FRONTEND_URL` (default `http://localhost:3000`) because Express verifies JWTs from its `/api/auth/jwks` and calls its `/api/auth/sign-up/email` when seeding or when an admin creates an operator.

```bash
npm run seed           # idempotent categories/areas/centers + demo accounts (client must be running)
npm test               # full HTTP integration suite (60 tests; both servers running + seeded DB)
```

Demo accounts created by the seed (password `GreenLoop@2026`, override with `DEMO_PASSWORD` / `DEMO_*_EMAIL`):

| Role | Email |
| --- | --- |
| Admin | `admin@greenloop.test` |
| Operator | `operator@greenloop.test` |
| Customer | `customer@greenloop.test` |

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Nodemon development server on `:5000` |
| `npm start` | Production start (`node server.js`) |
| `npm run seed` | Idempotent demo seed (requires Next.js client + MongoDB) |
| `npm test` | End-to-end HTTP integration suite (requires both servers running and seeded data) |

## Environment variables

See `.env.example` (matches `src/config/env.js`). Required: `MONGODB_URI`, `FRONTEND_URL`. Common optional values: `PORT` (5000), `NODE_ENV`, `MONGODB_DATABASE` (`smartwaste`), `PUBLIC_API_URL`, `AUTH_JWKS_URL` (`${FRONTEND_URL}/api/auth/jwks`), `AUTH_ISSUER` (`FRONTEND_URL`), `AUTH_AUDIENCE` (`FRONTEND_URL`), `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CURRENCY` (`usd`), `CLOUDINARY_*`, `IMGBB_API_KEY`, `UPLOAD_LOCAL_FALLBACK`, `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_API_BASE_URL`, `DEMO_*`.

Never commit `.env`.

## Structure

```text
server.js                     root bootstrap only: validate env, connect MongoDB, start HTTP
src/
├── app.js                    Express wiring (helmet, CORS, rate limits, raw Stripe webhook, JSON, routes)
├── config/                   env.js (validated config), db.js (shared Mongoose connection), cloudinary.js, stripe.js, gemini.js
├── middleware/               verifyToken, verifyAdmin/Operator/Customer, databaseMiddleware, validateRequest, rateLimiters, upload, errorHandler
├── module/<feature>/         route.js, controller.js, service.js, model.js, validation.js (singular feature folders)
│   ├── user, category, area, operator, request, payment, recycling, recyclingCenter, notification, dashboard, upload, ai
├── scripts/seed.js           idempotent reference data + demo accounts (via Better Auth sign-up)
└── utils/                    ApiError, ApiResponse, asyncHandler, constants (roles, statuses, transitions, time slots), pagination helpers
tests/api.test.js             full integration suite (60 tests, cleans up its own data)
```

Feature modules follow the same layered flow: `route` (path + middleware) → `validation` (Zod) → `controller` (HTTP envelope) → `service` (business rules + DB) → `model` (Mongoose schema/indexes).

## Key behaviour

- **Status workflow:** `REQUESTED → APPROVED → SCHEDULED → COLLECTED → AWAITING_PAYMENT → PAID → COMPLETED`, with `REJECTED`/`CANCELLED` before collection. Invalid transitions return `403`/`400` in the standard envelope.
- **Fees:** estimated fee at creation and final fee at collection are computed server-side from stored price-per-kg snapshots (`Σ actualWeight × pricePerKgSnapshot`). Client-supplied fees/statuses are ignored.
- **Payments:** `POST /api/payments/initiate` creates a Stripe Checkout Session; `POST /api/payments/success` retrieves and verifies it server-side before marking the request `PAID`; `fail`/`cancel` check Stripe does not report paid first; retries create a new session. The webhook (`/api/payments/webhook`, raw body, mounted before `express.json`) re-fetches the session and runs the same idempotent finalization.
- **Recycling:** only after payment `PAID`; `recyclableWeight + nonRecyclableWeight` must equal the item's actual weight; one record per `(requestId, categoryId)`; completion requires every category `PROCESSED`.
- **Roles:** public sign-up only creates active `CUSTOMER`; admins create operators via `POST /api/operators` (Better Auth sign-up + role promotion in MongoDB); deactivated accounts are blocked immediately (`ACCOUNT_DISABLED`).
- **Serverless deployment:** `vercel.json` mounts `src/app.js` for all routes. `databaseMiddleware` lazily opens the cached MongoDB connection on the first business request, so the API works without `server.js` running. Set `NODE_ENV=production` on Vercel. See the workspace `docs/DEPLOYMENT.md` for the full Vercel environment table and verification steps.

## Verification status (24 Dec 2026)

- `npm test` → **60 passed, 0 failed** (health/envelope, Better Auth sign-in + JWKS/JWT claims, role guards, profile, registration hardening, admin CRUD, operator management, full request lifecycle, Stripe payment rules and ownership, recycling and completion rules, notifications, dashboards, AI/upload validation, cleanup).
- Live deployment: `/api/health` 200, `/api/categories` 200 with CORS for the live client, `/api/ai/chat` 200 with `gemini-3.5-flash-lite`, demo Admin/Operator JWT accepted by `/api/users/me` and role dashboards.
