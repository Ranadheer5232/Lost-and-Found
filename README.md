<div align="center">

# 🎒 Campus Lost & Found Portal

**A privacy-first lost & found platform with verified ownership, supervised OTP handover, and a tamper-evident custody trail.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Render-46E3B7?logo=render&logoColor=black)](https://lost-and-found-j8i1.onrender.com)
[![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=nextdotjs)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict-blue?logo=typescript)](https://www.typescriptlang.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-CSS-38BDF8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Tests](https://img.shields.io/badge/tests-30%20Vitest%20%2B%204%20Playwright-brightgreen)](#testing)
[![License](https://img.shields.io/badge/License-MIT-green)](./LICENSE)

**Built by [Ranadheer Reddy.A](https://github.com/Ranadheer5232)** · [Live App](https://lost-and-found-j8i1.onrender.com) · [Features](#-features) · [Screenshots](#-screenshots) · [Architecture](#-architecture) · [Quick Start](#-quick-start) · [API](#-api-overview) · [Security](#-security-design) · [Deployment](#-deployment)

</div>

---

## 🎯 Executive Summary (Why This Project Stands Out)

| Dimension | Engineering Delivery |
| --- | --- |
| **Live Production Deployment** | Deployed end-to-end on **Render + MongoDB Atlas + S3/R2 Object Storage + Nodemailer SMTP** (`https://lost-and-found-j8i1.onrender.com`) |
| **Clean Architecture** | Strict layered TypeScript backend (`Route Handlers -> Services -> Repositories -> Mongoose Models`) with shared **Zod** validation across client and server |
| **Security & Privacy First** | AES-256-GCM encrypted private details with key rotation, explicit `toPublicDTO`/`toSecurityDTO` mappers, EXIF-stripped blurred WebP previews, and fail-closed RBAC |
| **Integrity & Concurrency** | Append-only **SHA-256 hash-chained custody log** (`verifyChain`), atomic OTP handovers, optimistic concurrency locks, and idempotency keys |
| **Real-Time & Automation** | Live Server-Sent Events (`/board` & in-app OTP delivery), hybrid lexical + semantic + image `pHash` matching, and scheduled ageing/disposal jobs |
| **Automated Verification** | **30/30 Vitest tests across 13 suites**, **4/4 Playwright E2E production flows**, `tsc --noEmit`, ESLint, and GitHub Actions CI |

---

## 📖 About

On a large university campus, lost items are usually posted in informal chat groups or on notice boards. That is noisy, unverified, and easy to abuse: anyone can claim a laptop by saying *"it's mine"*.

**Campus Lost & Found Portal** (configured for Lovely Professional University, Phagwara) solves this *"recovery paradox"*: people need to see what was lost or found in real time, while the details that prove true ownership stay protected.

- The **live public board** updates over Server-Sent Events (SSE), showing blurred object photos, term-redacted descriptions, and generalised campus areas — never exact storage spots or private identifying details.
- **Ownership is verified** through hidden challenge questions written by the finder (finders themselves are blocked from viewing prompts or claiming their own found report).
- **Handover is supervised by Campus Security** using a single-use 6-digit OTP, digital canvas signature capture, and a downloadable **PDF handover proof**.
- When handover completes, both the found item and the claimant's matched lost notice automatically close and leave the public board.
- Every transition is written to an append-only **SHA-256 hash-chained custody log** (`verifyChain(itemId)`).

---

## ✨ Features

### For Campus Members (`MEMBER` — Students & Staff)
- Report lost or found items with up to 5 photos, category, campus location dropdown **or manual campus address entry**, date/time, and item attributes (`color`, `brand`, `size`, `marks`).
- View real-time **Lost Notices** and **Found Items** on `/board` synced live via `/api/public/stream` (SSE).
- Receive smart match suggestions (`/matches`) with an explainable **"Why this matched"** breakdown (`text`, `semantic`, `category`, `attributes`, `location`, `time`, `pHash`).
- Answer private ownership verification questions to claim an item (3 attempts max, then flagged for Security review).
- Receive single-use 6-digit handover OTPs in-app via live SSE + email (never persisted in plaintext in MongoDB notifications).
- Reset forgotten passwords via a **6-digit email OTP** or single-use reset link (`/forgot-password`).

### For Campus Security (`SECURITY`)
- Log intake and custody events (`RECEIVED_BY_SECURITY`, `STORED_AT_LOCATION`, etc.) and print **QR custody labels** (`/security/labels/[itemId]`).
- Scan any QR tag (`/scan/[token]`) to jump directly to the item, decrypted private details, and active claims.
- Review borderline/locked claims (`/security/claims`) and run the **OTP + signature pad handover wizard** (`/security/handover/[claimId]`).
- Generate signed **handover proof PDFs** embedding the custody-chain head hash, and inspect custody timelines (`/custody/[itemId]`) for tampering.

### For Admins (`ADMIN`)
- Manage item categories, sensitive redaction terms, and campus locations/zones (`/admin/taxonomy`).
- Configure global and per-category **ageing policies** and approve item disposals (`DONATED`, `RECYCLED`, `DESTROYED`, `HANDED_TO_AUTHORITY`) (`/admin/ageing`).
- Manage user accounts, active status, role promotions, and forced password resets (`/admin/users`).
- Monitor recovery KPIs, Recharts visualisations, inclusive **From/To** date-filtered reports, formula-safe CSV export, audit logs (`/admin/audit`), and feature flags (`/admin/system`).

### Platform Highlights
- **Privacy-First Image Pipeline (Sharp)**: magic-byte verification, EXIF/GPS metadata stripping, WebP conversion (`orig`, `thumb`, and `blurred` public previews), and 64-bit perceptual hashing (`dHash`).
- **Hybrid Matching**: Jaccard lexical overlap + 128-dim semantic embeddings (with optional OpenAI API support) + category, attributes, hierarchical location proximity, time decay, and image `pHash` similarity.
- **PWA & UI**: Offline-capable public board, dark mode toggle, responsive institutional design, and interactive **OpenAPI / Swagger UI** at `/api/docs`.

---

## 📸 Screenshots

| Portal Home | Public Redacted Board & Map | Match Breakdown |
| :---: | :---: | :---: |
| ![Portal Home](./docs/screenshots/01-landing.png) | ![Public Board](./docs/screenshots/02-public-board.png) | ![Match Breakdown](./docs/screenshots/04-matches.png) |

| Security Custody Console | Hash-Chained Custody Timeline | Admin Operations & Analytics |
| :---: | :---: | :---: |
| ![Security Console](./docs/screenshots/05-security-console.png) | ![Custody Timeline](./docs/screenshots/06-custody-timeline.png) | ![Admin Dashboard](./docs/screenshots/07-admin-dashboard.png) |

---

## 🏗 Architecture

```mermaid
flowchart LR
  UI["Next.js 14 App Router UI<br/>React · Tailwind · RHF · TanStack Query"]
  MW["Middleware<br/>CSP nonce · HSTS · CORS"]
  API["Route Handlers (Node.js)<br/>Zod validation + RBAC guards"]
  SVC["Domain Services<br/>Item · Matching · Claim · Handover · Custody · Ageing · Auth"]
  REPO["Repositories + DTO Mappers<br/>toPublicDTO / toReporterDTO / toSecurityDTO"]
  DB[("MongoDB")]
  STORE["Storage Provider<br/>Local Disk / S3 & R2"]
  CACHE["Cache & Rate Limiter<br/>Shared Redis / Memory"]
  NOTIF["Notification Provider<br/>In-app · SSE · Nodemailer SMTP"]

  UI --> MW --> API --> SVC
  SVC --> REPO --> DB
  SVC --> STORE
  API --> CACHE
  SVC --> NOTIF --> UI
```

### Claim → OTP Handover Flow

```mermaid
sequenceDiagram
  actor Claimant
  participant API as Next.js API + Services
  participant DB as MongoDB
  actor Security as Security Officer

  Claimant->>API: GET /api/items/:id/questions
  API-->>Claimant: Question prompts only (finders blocked with 403)
  Claimant->>API: POST /api/items/:id/claims (answers + idempotencyKey)
  API->>DB: Score encrypted answers, log VerificationAttempt
  API-->>Claimant: VERIFICATION_PASSED / NEEDS_REVIEW / 3-attempt lockout
  Security->>API: POST /api/handovers/:claimId/start
  API->>DB: Store SHA-256(OTP), 10-min expiry; save masked Notification
  API-->>Claimant: Ephemeral 6-digit OTP via SSE + Email
  Claimant-->>Security: Provides OTP & signs on pad in person
  Security->>API: POST /api/handovers/:claimId/complete
  API->>DB: Atomic lock -> RETURNED (Found + matched Lost), append custody event
  API-->>Security: Downloadable Handover Proof PDF
```

### Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 14 (App Router), React 18, TypeScript (strict) |
| Styling & UI | Tailwind CSS, `class-variance-authority`, `lucide-react`, Recharts, Leaflet |
| Forms & Data | React Hook Form, Zod, TanStack Query |
| Auth | Auth.js (NextAuth v5) with Credentials provider + 12h JWT sessions |
| Database | MongoDB + Mongoose |
| Files & Images | Sharp, LocalStorageProvider / S3StorageProvider (AWS S3 / Cloudflare R2) |
| PDF & QR | `pdf-lib`, `qrcode` |
| Realtime | Server-Sent Events (`/api/public/stream`, `/api/events/stream`) |
| Infra | Redis (`ioredis`, optional), Nodemailer SMTP, Pino, Sentry (optional) |
| Quality | Vitest, Playwright, ESLint, Prettier, Husky, GitHub Actions |

Design decisions are documented as ADRs in [`docs/adr/`](./docs/adr/), alongside query performance benchmarks in [`docs/PERFORMANCE.md`](./docs/PERFORMANCE.md) and a product/engineering writeup in [`CASE_STUDY.md`](./CASE_STUDY.md).

---

## 🚀 Quick Start

### Prerequisites
- **Node.js 20+**
- **MongoDB** (Atlas connection URI, Docker Compose, or local `mongod`)

### Local Setup

```bash
git clone https://github.com/Ranadheer5232/lost-and-found.git
cd lost-and-found
cp .env.example .env       # Fill in MONGODB_URI, secrets, and SMTP/S3 if needed
docker compose up -d       # Optional: starts local MongoDB + Redis
npm install
npm run seed               # Seeds campus users, categories, LPU locations, and sample items
npm run dev
```

Open `http://localhost:3000` (Public register at `/board`, API docs at `/api/docs`).

### Demo Accounts (Seeded by `npm run seed`)
Password for all seeded accounts: `CampusUser123!`

| Role | Email | Capabilities |
| --- | --- | --- |
| `MEMBER` | `student@lpu.in`, `maya@lpu.in` | Report lost/found items, view matches, submit claims, receive handover OTP |
| `SECURITY` | `security@lpu.in` | Custody intake, view private details, review claims, OTP + signature handover, QR labels |
| `ADMIN` | `admin@lpu.in` | Everything, plus taxonomy, ageing/disposal, user roles, analytics & audit logs |

> ⚠️ **Security note:** One-click demo buttons on `/login` only render when `NEXT_PUBLIC_DEMO_MODE=true` at build time and default to **off** in production. Never seed demo accounts in a public live deployment without rotating passwords.

### Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | ✅ | MongoDB / Atlas connection string (include `/campus_lost_found` before `?`) |
| `AUTH_SECRET` | ✅ | Auth.js JWT signing secret (32+ random chars; non-default required in prod) |
| `FIELD_ENCRYPTION_KEYS` | ✅ | `version=64hex` list for AES-256-GCM (e.g. `v1=...`) |
| `FIELD_ENCRYPTION_ACTIVE_VERSION` | ✅ | Active encryption key version (`v1`) |
| `CRON_SECRET` | ✅ | Bearer secret protecting `POST /api/jobs/ageing` (timing-safe verified) |
| `NEXT_PUBLIC_APP_URL` | ✅ | Public app origin URL (used for CORS and email links) |
| `AUTH_URL` | – | Explicit Auth.js base URL (`https://...`); optional when `trustHost: true` |
| `STORAGE_PROVIDER` | – | `local` (default) or `s3` (recommended for Render/Vercel) |
| `LOCAL_STORAGE_DIR` | – | Upload directory when using `local` (default `.data/uploads`) |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | `s3` only | AWS S3 / Cloudflare R2 / MinIO settings |
| `REDIS_URL` | – | Redis connection string for shared rate limiting & caching (falls back to memory) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | For email | Real SMTP delivery (e.g. Gmail App Password; Ethereal preview in dev if unset) |
| `OPENAI_API_KEY` | – | Optional semantic embeddings (local 128-dim fallback otherwise) |
| `SENTRY_DSN` | – | Optional Sentry DSN |
| `DEMO_MODE` / `NEXT_PUBLIC_DEMO_MODE` | – | Set `false` in production (default) |

Generate strong production secrets:
```bash
node -e "const c=require('crypto'); console.log('AUTH_SECRET='+c.randomBytes(32).toString('hex')); console.log('CRON_SECRET='+c.randomBytes(32).toString('hex')); console.log('FIELD_ENCRYPTION_KEYS=v1='+c.randomBytes(32).toString('hex'));"
```

### Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Develop, build, and run production Next.js server |
| `npm run typecheck` | Strict TypeScript check (`tsc --noEmit`) |
| `npm run lint` / `format` | ESLint / Prettier |
| `npm test` | Run all 30 Vitest unit & service tests across 13 suites |
| `npm run test:coverage` | Run tests with V8 coverage |
| `npm run test:e2e` | Run Playwright E2E suite (`node scripts/run-e2e.mjs` runs full seed + build + E2E + ageing) |
| `npm run seed` | Seed campus data and generate item preview images |
| `npm run jobs:ageing` | Run unclaimed-item ageing sweep manually |
| `npm run jobs:rotate-keys` | Re-encrypt `ItemPrivateDetails` under `FIELD_ENCRYPTION_ACTIVE_VERSION` |

---

## 🔌 API Overview

Interactive docs: `/api/docs` (OpenAPI spec at `/api/openapi.json`).

| Area | Endpoints |
| --- | --- |
| Health | `GET /api/health`, `GET /api/ready` |
| Auth | `POST /api/auth/register`, `forgot-password`, `reset-password`, `change-password`, `verify-email`, `GET /api/auth/me` |
| Public | `GET /api/public/board`, `/api/public/items/:id`, `/api/public/map`, `/api/public/stream` |
| Items | `GET/POST /api/items`, `GET /api/items/mine`, `GET /api/items/:id`, `POST /api/uploads` |
| Matches | `GET /api/matches`, `PATCH /api/matches/:id` |
| Claims | `GET /api/items/:id/questions`, `POST /api/items/:id/claims`, `GET /api/claims`, `GET /api/claims/mine`, `POST /api/claims/:id/review`, `cancel` |
| Handover | `POST /api/handovers/:claimId/start`, `complete`, `GET .../proof` |
| Custody & QR | `GET/POST /api/custody/:itemId`, `GET /api/items/:id/qr`, `GET /api/scan/:token` |
| Admin | `categories`, `locations`, `ageing-policies`, `disposal`, `analytics`, `export/csv`, `users`, `audit-logs`, `system` |
| Jobs | `POST /api/jobs/ageing` (`CRON_SECRET` Bearer token or `ADMIN` session) |

---

## 🔐 Security Design

| Concern | Approach |
| --- | --- |
| Private details | Stored in `ItemPrivateDetails` encrypted with AES-256-GCM and per-record IVs; supports zero-downtime key rotation. |
| Public exposure | Explicit DTO mappers (`toPublicDTO`, `toReporterDTO`, `toSecurityDTO`), redacted text, blurred images, and generalised areas. |
| Ownership proof | Exact + fuzzy scoring (`>= 60%` length-ratio guard prevents single-character bypasses), 3-attempt lockout, finder claim blocking (`403`). |
| Handover | Single-use 6-digit OTP stored as SHA-256 hash, 10-min expiry, atomic 5-attempt cap, signed PDF proof; OTP never persisted plaintext in `Notification`. |
| Integrity | Append-only SHA-256 hash-chained `CustodyEvent` log with `verifyChain(itemId)` tampering detection. |
| Concurrency | Partial unique indexes + optimistic `version` locks prevent double handovers or signature rollback races. |
| Auth & Secrets | `bcryptjs` hashing, `tokenVersion` revocation, fail-closed JWT checks, production secret enforcement in `getEnv()`, timing-safe cron comparison. |
| Abuse control | Shared Redis / in-memory sliding-window rate limits keyed on IP and email+IP (prevents victim account lockout DoS). |
| Web hardening | Nonce-based CSP, HSTS, `X-Frame-Options: DENY`, API origin validation, pre-read upload size checks + magic-byte inspection, path-traversal guards. |
| Auditing | Immutable `AuditLog` records across auth, claims, handovers, taxonomy, users, and disposals. |

See [`THREAT_MODEL.md`](./THREAT_MODEL.md) for the full threat analysis.

---

## 🧪 Testing

- **Unit & Integration (`npm test`)**: **30 tests across 13 Vitest suites** running against `mongodb-memory-server` covering models, auth/OTP/RBAC, Sharp image pipeline, manual location reporting, hybrid matching, AES-GCM encryption & key rotation, concurrency/OTP races, ageing/disposal, public redaction, admin date analytics, and security hardening.
- **End-to-End (`node scripts/run-e2e.mjs`)**: **4 Playwright flows** against a production `next build` covering full lost/found -> match -> claim -> live SSE OTP -> signature handover -> PDF proof, public redaction, real-time SSE propagation across open boards, and RBAC denial.
- **Load & Benchmarks**: `k6` script in [`tests/load/k6-board-and-claim.js`](./tests/load/k6-board-and-claim.js) and local HTTP benchmark in [`scripts/bench-local.mjs`](./scripts/bench-local.mjs).

---

## ☁️ Deployment

### Recommended: Render + MongoDB Atlas + Cloudflare R2 (or AWS S3)
1. **MongoDB Atlas**: Allow your host IP (`0.0.0.0/0`) under Network Access and use a `MONGODB_URI` including `/campus_lost_found`.
2. **Cloudflare R2 / S3** *(required on Render Free tier so uploaded photos/PDFs persist across sleeps)*: Set `STORAGE_PROVIDER=s3` and `S3_*` credentials.
3. **Render Web Service**:
   - **Build Command**: `HUSKY=0 npm ci --include=dev && npm run build`
   - **Start Command**: `npm run start`
   - **Health Check Path**: `/api/health`
   - Set all required secrets (`AUTH_SECRET`, `CRON_SECRET`, `FIELD_ENCRYPTION_KEYS`), `NEXT_PUBLIC_APP_URL`, `AUTH_URL`, and SMTP variables (`NODE_ENV=production` rejects placeholder secrets).

### Alternative: Vercel
[`vercel.json`](./vercel.json) configures daily `/api/jobs/ageing` cron execution (`0 2 * * *`). You must configure `STORAGE_PROVIDER=s3` and `REDIS_URL`.

> **Known Scaling Limitation:** Real-time SSE streams (`/api/events/stream`, `/api/public/stream`), `notificationBus`, and the in-memory rate-limit/cache fallback only operate within a single stateful Node.js instance. For multi-instance serverless deployments, set `REDIS_URL` and add Redis Pub/Sub for cross-instance SSE fan-out.

---

## 🗂 Project Structure

```text
src/
├── app/            # Pages and API route handlers (App Router)
├── components/     # UI, layout, map, and report form components
├── lib/            # env validation, constants, logger, i18n, date/hash utils
└── server/
    ├── auth/       # Auth.js v5 configuration
    ├── models/     # Mongoose schemas & partial/compound indexes
    ├── repositories/
    ├── services/   # Domain business logic
    ├── matching/   # Lexical & hybrid matching + embeddings
    ├── policies/   # RBAC, shared-Redis/memory rate limiting, sanitisation, errors
    ├── providers/  # Local/S3 storage, Redis/memory cache, SSE/SMTP notifications
    ├── security/   # AES-256-GCM encryption & password hashing
    ├── validators/ # Shared Zod schemas
    └── jobs/       # Seed, ageing sweep, key rotation
tests/              # Vitest unit/service, Playwright E2E, k6 load
docs/               # ADRs, performance evidence, screenshots
```

---

## 🛣 Roadmap

- [ ] AI image tagging (colour, brand, object type) from uploaded photos
- [ ] Instant email / push alert when a high-confidence match is posted
- [ ] Claim fraud-risk scoring for Security reviewers
- [ ] TOTP two-factor authentication for `SECURITY` and `ADMIN` accounts
- [ ] Public QR verification page to validate a handover PDF against the custody chain
- [ ] Redis Pub/Sub adapter for multi-instance SSE scaling

---

## 🤝 Contributing & License

- Issues and pull requests are welcome — see [`CONTRIBUTING.md`](./CONTRIBUTING.md) first (commits are checked by Husky and `lint-staged`).
- Released under the [MIT License](./LICENSE).

---

## 👤 Author

**Ranadheer Reddy.A** · Lovely Professional University  
- **GitHub**: [https://github.com/Ranadheer5232](https://github.com/Ranadheer5232)  
- **Email**: [addugalaranadheer@gmail.com](mailto:addugalaranadheer@gmail.com)  
- **Live Deployment**: [https://lost-and-found-j8i1.onrender.com](https://lost-and-found-j8i1.onrender.com)
