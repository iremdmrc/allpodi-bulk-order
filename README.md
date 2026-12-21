# Allpodi Bulk

## Overview

Allpodi Bulk is a full-stack B2B custom-products platform. A customer picks a sample product, places their own artwork on it, and sends a bulk request of at least 15 pieces, split by colour and size. Staff enter producer bids; the customer compares them and picks one through a mock checkout. No real payment is taken, and fulfilment happens outside the app. The app is planned to run as a feature inside allpodify.com.

## Architecture

Two independently deployable projects that only talk over HTTP — neither
has a filesystem dependency on the other.

- **Frontend** (`frontend/`) — React 19 + Vite, client-side routed (React
  Router). Built to static assets (`frontend/dist/`) and served by Nginx.
- **Backend** (`backend/`) — Node + Express 5 + Prisma ORM, a stateless
  JSON API under `/api/v1`. Runs as a long-lived Node process behind
  Nginx (`TRUST_PROXY=1`).
- **Database** — PostgreSQL, accessed exclusively through Prisma
  (`backend/prisma/schema.prisma` + `backend/prisma/migrations/`).
- **Object storage** — AWS S3 holds all managed catalogue images
  (products/categories/solutions) and customer-uploaded artwork. Local
  disk storage is a dev-only fallback and is refused outright at startup
  when `NODE_ENV=production`.
- **Reverse proxy** — Nginx terminates TLS and serves the built frontend
  at `/` on `your-domain.com`/`admin.your-domain.com`. The API is
  proxied on its **own subdomain**, `api.your-domain.com` (whole host
  → the backend's internal port), not a path under the main domain. See
  [Nginx Routing](#nginx-routing).

## Repository Structure

```
/
  frontend/            React + Vite app (customer site + admin panel)
    src/
    public/
    .env.example
  backend/              Express + Prisma API
    src/
    prisma/             schema.prisma + migrations/
    scripts/            operational/maintenance scripts
    test/
    server.js
    DEPLOYMENT.md        deploy, backup/restore, prod bootstrap runbook
    .env.example
  package.json          root orchestration scripts (dev/build/lint/test)
  README.md             this file
  .gitignore
```

`backups/` (local Postgres dumps) and `node_modules/` exist on disk in
this checkout but are intentionally untracked — see
[Security Notes](#security-notes).

## Core Modules

- **Products / Categories** — `Product` ↔ `Category` is many-to-many
  (`ProductCategory`); each product has one `primaryCategoryId` plus
  optional secondary categories for cross-listing. Fully editable via
  Admin; no catalogue change requires a code deploy.
- **Solutions** — curated, named bundles of real products aimed at a
  specific buyer need (e.g. "Employee Welcome Kits"), each with an
  Admin-managed hero image and copy.
- **RFQ / Leads** — a customer's "Request a Quote" creates a `Lead` +
  `RFQ`, surfaced on the Admin Leads/RFQs inbox.
- **Producer bids** — staff add each producer's quote to a request (`ProducerBid`). The first bid moves the request to `PENDING_BIDS`. Staff can edit or remove a bid while the request is still open. The customer compares the bids at `/bids/:token`, picks one through a mock checkout, and the request moves to `SENT_TO_PRODUCER`. Producers have no accounts; their bids are entered by staff.
- **Colour lines** — one request can hold several colours, each with its own quantity and size split. The 15-piece minimum applies to the request total, and each colour may appear once.
- **Customer accounts** (`/account`) — sign up or sign in with email and password (bcrypt hash, HttpOnly session cookie, 7 days). A signed-in customer sees all their requests on any device, opens one to compare producer bids, and chooses one. A bids link can be saved to the account from `/bids/:token` or from the "Saved in this browser" list on the account page. Requests submitted before signing in stay in localStorage until they are saved.
- **Quotations** — staff turn an RFQ into a `Quotation` (immutable once
  sent, versioned). The customer receives a `/quote/:token` link to
  view/download a PDF and Accept, Decline, or Request a Revision.
- **Corporate Gifting** — a dedicated marketing/catalogue surface
  (`/corporate-gifting`) for gift-kit-oriented buyers, built on the same
  Product/Solution data.
- **Analytics / Dashboard** — first-party, cookie-free website analytics
  (`AnalyticsEvent`: page views, product views, RFQ funnel, WhatsApp/
  contact clicks) ingested via `POST /api/v1/analytics/collect` and
  summarized on the Admin Dashboard (Overview, Website, Sales, Products,
  Catalogue Health tabs).
- **Product QA (`PRODUCT_REVIEW_PENDING`)** — a per-product attribute flag
  admins use to flag/track catalogue entries needing another look
  ("Reopen Review" sets it; "Mark Review Complete" removes it — its
  absence means review complete).
- **Studio** — an interactive customization workflow
  (`/customize/:productId`) for `customizable=true` products that have a
  `CUSTOMIZATION_FRONT` asset and an active `FRONT` placement zone
  (`studioReady`). Non-ready customizable products still work through the
  standard Request-a-Quote flow.

## Prerequisites

- Node.js ≥ 20
- npm
- PostgreSQL (local instance for development)
- AWS account with an S3 bucket + credentials (for artwork/image storage
  in any environment where you don't want the local-disk dev fallback)

## Local Development Setup

```bash
git clone <your-repo-url>
cd allpodi-bulk

cd backend && npm install && cp .env.example .env   # fill in DATABASE_URL etc.
cd ../frontend && npm install
```

Or use the root orchestration scripts once both `.env` files exist:

```bash
npm run dev:backend    # terminal 1
npm run dev:frontend   # terminal 2
```

Frontend: http://localhost:5173/ · Backend: http://localhost:4001/

## Tests

```bash
cd backend && npm test     # node --test (backend unit and service tests)
cd frontend && npm test    # vitest (frontend unit tests)
cd frontend && npm run typecheck   # tsc --noEmit (TypeScript modules)

# Database checks for customer accounts (writes test rows to the local
# database, then removes them; refuses a database that is not on this machine):
cd backend && RUN_DB_TESTS=1 npm test
```

## Backend Environment Variables

Full annotated template: [`backend/.env.example`](./backend/.env.example).
Highlights (see the file for defaults and comments):

| Variable | Purpose |
|---|---|
| `PORT` | HTTP port the server listens on (default `4001`) |
| `DATABASE_URL` | PostgreSQL connection string — required in every environment |
| `FRONTEND_ORIGIN` | Comma-separated CORS allowlist |
| `PUBLIC_APP_URL` | Canonical frontend origin — builds `/quote/:token` links and the sitemap |
| `BACKEND_PUBLIC_URL` | This backend's own reachable base URL (local artwork preview links, dev only) |
| `JWT_SECRET` | Signs the admin session cookie — required in production |
| `ARTWORK_URL_SECRET` | Signs dev-only local artwork preview links (unused once S3 is configured) |
| `TRUST_PROXY` | Set `1` behind Nginx/ALB so `req.ip` is correct |
| `AWS_REGION` / `AWS_S3_BUCKET` / `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `S3_BASE_URL` | S3 object storage — all three of bucket/key/secret required in production |
| `WHATSAPP_NUMBER` | Digits + country code; blank disables the WhatsApp CTA |
| `SUPPORT_EMAIL` | Optional contact channel, shown only if set |
| `NODE_ENV` | `production` enables secure cookies, fail-fast config, script refusals |
| `ALLOW_DEV_SEED` | Dev/maintenance only — required to run `prisma/seed.js` when `NODE_ENV=production` |
| `ALLOW_ADMIN_BOOTSTRAP` | Dev/maintenance only — required to run `prisma/createStaffUser.js` when `NODE_ENV=production` |

Startup validation (`backend/src/startup/validateConfig.js`) refuses to
boot in production if `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_ORIGIN`,
`PUBLIC_APP_URL`, or a complete S3 credential set is missing, and prints
exactly what's missing rather than starting half-configured.

## Frontend Environment Variables

Full template: [`frontend/.env.example`](./frontend/.env.example).

| Variable | Purpose |
|---|---|
| `VITE_API_BASE_URL` | Backend API base URL — **build-time**, baked into the bundle by `vite build` |
| `VITE_USE_MOCK_CATALOG` | Dev-only opt-in to serve the local mock catalogue instead of the real API; never active in a production build regardless of value |

No backend-only secret is ever exposed under a `VITE_` prefix.

## Database Setup

```bash
cd backend
createdb allpodi_dev            # or your provider's equivalent
cp .env.example .env               # set DATABASE_URL to point at it
npm run prisma:migrate             # dev workflow — creates tables
npm run seed                       # optional, dev-only demo catalogue
node scripts/seedStudioSamples.js --apply   # Studio samples: hoodie and cap (dry run without --apply)
```

## Prisma Workflow

- **Local dev**: `npm run prisma:migrate` (`prisma migrate dev`) — may
  prompt for/apply destructive changes; dev database only.
- **Every other environment**: `npm run prisma:deploy` (`prisma migrate
  deploy`) — applies committed migrations only, never destructive,
  never interactive.
- Schema source of truth: `backend/prisma/schema.prisma`. Every schema
  change ships as a new migration under `backend/prisma/migrations/`,
  committed to git — migration SQL is never gitignored.

## Running Locally

```bash
npm run dev:backend     # nodemon server.js
npm run dev:frontend    # vite dev server
```

## Building Frontend

```bash
cd frontend
npm ci
npm run lint     # oxlint
npm run build     # → frontend/dist/
```

Set `VITE_API_BASE_URL` in the build environment **before** running
`npm run build` — it is compiled into the static bundle, not read at
runtime.

## Backend Production Start

```bash
cd backend
npm ci --omit=dev
npm run prisma:generate
npm run prisma:deploy
npm start          # node server.js
```

Run under a process manager or container orchestrator that restarts on
crash (pm2/systemd/container restart policy — none is bundled; pick
whichever fits the actual host). Health check: `GET /health` — `200
{"status":"ok"}` only once a real `SELECT 1` against the database
succeeds, `503` otherwise; point the process manager / load balancer's
health probe here.

## Vercel Deployment

One Vercel project serves both parts: the built frontend (`frontend/dist`) and
the API, which runs as a serverless function from `api/index.js` (the Express
app in `backend/server.js`). Because both share one domain, the session
cookies (`SameSite=strict`) work without any cross-site configuration.

Steps:

1. **Database.** Create a hosted PostgreSQL database (for example Neon from the
   Vercel Marketplace). Keep its connection string out of the repository.
2. **Import the project.** In Vercel, import this GitHub repository with the
   repository root as the project root. `vercel.json` sets the install, build
   and output settings.
3. **Environment variables** (Project Settings → Environment Variables,
   Production). Set the values yourself; none are stored in the repository.

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | the hosted PostgreSQL connection string |
   | `JWT_SECRET` | a long random string |
   | `ARTWORK_URL_SECRET` | a different long random string |
   | `FRONTEND_ORIGIN` | `https://<your-project>.vercel.app` |
   | `BACKEND_PUBLIC_URL` | `https://<your-project>.vercel.app` |
   | `PUBLIC_APP_URL` | `https://<your-project>.vercel.app` |
   | `TRUST_PROXY` | `1` (Vercel sits in front of the function) |
   | `VITE_API_BASE_URL` | `/api/v1` (read at build time by the frontend) |
   | `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `S3_BASE_URL` | S3 bucket for artwork uploads (see S3 below) |

   Artwork cannot be stored on local disk on Vercel, so the S3 variables are
   required before customers can upload artwork.
4. **Migrate the database** once, from your machine, with the production
   connection string in your own shell environment:

   ```powershell
   $env:DATABASE_URL = "<production connection string>"
   npm --prefix backend run prisma:deploy
   ```

5. **Create the first admin** using the bootstrap steps in
   "Admin Users / Bootstrap Safety". `prisma/seed.js` refuses to run in
   production unless `ALLOW_DEV_SEED` is set, so the production catalogue has
   to be entered through the admin Catalogue pages.
6. **Deploy** and check `https://<your-project>.vercel.app/api/v1/products`
   returns JSON, then open the homepage and the Studio.

Notes: the function runs on Vercel's Node.js runtime, so cold starts add a
short delay to the first API request. The Prisma query engine for that runtime
is declared in `backend/prisma/schema.prisma` (`binaryTargets`).

## Production Deployment Overview

See [`backend/DEPLOYMENT.md`](./backend/DEPLOYMENT.md) for the full
pre-deploy checklist, required env vars, and the production
seed/bootstrap plan. Summary:

1. Build the frontend with the production `VITE_API_BASE_URL` set.
2. Install backend deps, `prisma generate`, `prisma migrate deploy`.
3. Set every required production env var (table above) — the server
   fails fast at boot if anything's missing.
4. Start the backend under a process manager, pointed at by Nginx.
5. Deploy `frontend/dist/` where Nginx serves it.
6. Create the first admin account (§ below) before advertising the admin
   UI as live.

## Nginx Routing

**The API lives on its own subdomain, not a path under the main domain.** `your-domain.com` and
`admin.your-domain.com` share one static root and have **no** `/api/`
location block; `api.your-domain.com` is a fully separate server block
that proxies its entire host to the backend.

```nginx
# ── API — its own subdomain, whole host proxied to the backend ─────────────
server {
    server_name api.your-domain.com;

    location / {
        proxy_pass http://localhost:4001;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 20M;
    }

    listen 443 ssl; # managed by Certbot
}

# ── Main website — static SPA, no API location block ────────────────────────
server {
    server_name your-domain.com www.your-domain.com;

    root /var/www/allpodi;
    index index.html;

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # SPA fallback — required for client-side routing (React Router)
    location / {
        try_files $uri $uri/ /index.html;
    }

    # /admin is served from its own subdomain, not this one
    location /admin {
        return 301 https://admin.your-domain.com$request_uri;
    }

    listen 443 ssl; # managed by Certbot
}

# ── Admin — same static root as the main site, different entry behavior ────
server {
    server_name admin.your-domain.com;

    root /var/www/allpodi;
    index index.html;

    location = / {
        return 301 /admin/login;
    }

    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }

    listen 443 ssl; # managed by Certbot
}
```

These blocks are an example. This repository does not change Nginx; adjust them to your host.

## Port Mapping

| Environment | Component | Port / URL | Purpose |
|---|---|---|---|
| Local | Frontend (Vite dev server) | `http://localhost:5173` | Frontend dev |
| Local | Backend (Express) | `http://localhost:4001` | Backend dev/API |
| Production | Public frontend | `https://your-domain.com/`, `https://www.your-domain.com/` | Nginx serves `/var/www/allpodi` (built `frontend/dist/`) |
| Production | Admin panel | `https://admin.your-domain.com/` | Same static root as the main site; `/` redirects to `/admin/login` |
| Production | Public API | `https://api.your-domain.com/api/v1/` | **Its own subdomain** — not a path under `your-domain.com` |
| Production | Backend internal | `127.0.0.1:4001` | Node process (PM2: `allpodi-api`), not directly internet-facing |

`4001` is the backend's built-in default (`process.env.PORT || 4001` in `server.js`). In production, `VITE_API_BASE_URL` must point at the API host, not the main domain: `https://api.your-domain.com/api/v1`. The main domain's Nginx block has no `/api/` location, so a build pointed at the wrong host silently serves `index.html` instead of JSON for every API call. Check real network requests in a browser after each deploy, not only the API host with curl. If the value is ever wrong, rebuild and redeploy.

## Production Database Promotion

There is no seeded default production catalogue. The current local
development database is the production-ready catalogue source (Products,
Categories, Solutions have been through completeness/cleanup passes) —
promote it via `pg_dump`/`pg_restore` rather than re-deriving it. See
`backend/DEPLOYMENT.md` §4 for the full plan, including the S3 bucket
remapping consideration if production uses a different bucket than the
promoted dev data was pointing at.

## Backups / Restore

Dumps live outside git (`backups/`, gitignored — see
[Security Notes](#security-notes)). Restoring a verified dump such as
`backups/<your-dump>.dump` into a fresh production
database:

```bash
createdb allpodi_production
pg_restore --no-owner --no-privileges -d allpodi_production \
  backups/<your-dump>.dump
cd backend && npm run prisma:deploy   # applies any migration newer than the dump
```

Full backup/restore runbook, retention policy, and the pre-migration
backup discipline: `backend/DEPLOYMENT.md` §3.

## S3

Non-secret production config (never commit credentials):

```
AWS_REGION=<your-region>
AWS_S3_BUCKET=<your-bucket>
S3_BASE_URL=https://<your-bucket>.s3.<your-region>.amazonaws.com
```

The bucket needs a public-read policy on the `products/*`, `categories/*`,
`solutions/*`, and `images/*` (legacy import) key prefixes — see
`backend/README.md`'s S3 bucket policy section for the exact policy JSON.
Object uploads never set a per-object ACL; the bucket's own policy is what
makes them publicly readable.

## Admin Users / Bootstrap Safety

There is no seeded default admin — `prisma/seed.js` never creates a
`StaffUser` row, to avoid a predictable baked-in credential. Create the
first admin once, after `prisma:deploy` succeeds and before the admin UI
is advertised as live:

```bash
NODE_ENV=production ALLOW_ADMIN_BOOTSTRAP=true \
  node prisma/createStaffUser.js --email=you@company.com --name="Your Name" --role=ADMIN
```

Omit `--password` to have the script generate and print a strong random
one exactly once — capture it immediately; it is never logged again.
`ALLOW_ADMIN_BOOTSTRAP` and `ALLOW_DEV_SEED` are maintenance-only escape
hatches — never set them as a persisted var in the long-running
production process.

## Analytics

First-party, cookie-free page/event analytics
(`backend/prisma/migrations/20260903120000_add_analytics_events`):
`PAGE_VIEW`, `PRODUCT_VIEW`, `PRODUCT_CARD_CLICK`, `CATEGORY_VIEW`,
`SOLUTION_VIEW`, `SEARCH`, `QUOTE_CTA_CLICK`, `RFQ_STARTED`,
`RFQ_SUBMITTED`, `WHATSAPP_CLICK`, `CONTACT_CLICK` — ingested via `POST
/api/v1/analytics/collect` (its own rate limiter) and summarized on the
Admin Dashboard's Website/Sales/Products/Catalogue Health tabs.

## Product Review Workflow

`PRODUCT_REVIEW_PENDING` is a per-product attribute (`ProductAttribute`)
admins use to flag a catalogue entry needing another look. Admin's
"Reopen Review" action sets it (`key=PRODUCT_REVIEW_PENDING,
value=true`); "Mark Review Complete" removes the row entirely — its
absence means review complete, not a `false` value.

## Security Notes

- `.env` / `.env.*` are gitignored everywhere except the checked-in
  `**/.env.example` templates — no real secret has ever been tracked.
- Database dumps (`backups/`, `*.dump`, `*.sql.gz`, `*.backup`) are
  gitignored and never committed — they contain customer PII (Lead/RFQ
  contact details, quotation recipients).
- `backend/prisma/migrations/**/migration.sql` is **never** gitignored —
  the full migration history stays tracked.
- **Legacy history warning**: an earlier commit in this repository's
  history (before the current `.gitignore` rules) contains a legacy DB
  dump with real password hashes and customer PII. It was removed from
  the working tree but remains reachable in git history; a full history
  rewrite (`git filter-repo`/BFG) is a separate, deliberate action for
  the repository owner — not performed as part of this audit.
- Production S3 credentials, `JWT_SECRET`, and `ARTWORK_URL_SECRET` must
  be real, random, per-environment values — never the `.env.example`
  placeholders.

## Testing

```bash
npm run verify             # backend tests, frontend tests, typecheck, lint, build
```

Backend: `node --test` (497 pass; the 5 database checks are skipped unless
`RUN_DB_TESTS=1`). Frontend: vitest (23 tests) and `tsc --noEmit`.

## Lint / Build

```bash
npm run lint:frontend      # oxlint — 0 errors (28 existing hook warnings)
npm run typecheck:frontend # tsc --noEmit
npm run build:frontend     # vite build
npm run test:backend       # node --test
npm run test:frontend      # vitest
npm run verify             # all of the above, in order
```

## Troubleshooting

- **Server refuses to boot in production**: read the printed error list
  from `src/startup/validateConfig.js` — it names every missing required
  var in one pass rather than failing on the first one.
- **Artwork/image upload "succeeds" then 404s later**: almost always a
  missing S3 bucket-policy statement for that asset type's key prefix
  (see [S3](#s3)) — production refuses local-disk fallback outright, so
  this is a policy gap, not a code bug.
- **`/health` returns 503**: database is unreachable from the backend
  process — check `DATABASE_URL` and network/security-group access, not
  application code.
- **Shared quote link (`/quote/:token`) is wrong/broken**: check
  `PUBLIC_APP_URL` — it, not `FRONTEND_ORIGIN`, is what builds that link
  and the sitemap.

## Rollback Overview

1. Keep the previous backend process/version available (don't remove the
   old deployment artifact until the new one is verified).
2. If a migration shipped with the deploy, restore the pre-migration
   `pg_dump` backup taken before deploying (see
   [Backups / Restore](#backups--restore)) rather than attempting to hand
   -write a down-migration.
3. Point Nginx's `proxy_pass`/document root back at the previous
   backend/frontend build, `nginx -t`, reload.
4. Verify `/health` and a few real pages/API calls before declaring the
   rollback complete.
5. Keep the failed deploy's logs and the backup used for rollback until
   the incident is understood — don't reuse that database state for a
   fresh migration attempt without confirming it's actually consistent.
