# LPU Campus Lost & Found — Lovely Professional University Recovery & Custody Register

![TypeScript Strict](https://img.shields.io/badge/TypeScript-strict-blue)
![Services Coverage](https://img.shields.io/badge/Services%20Coverage-86.54%25-brightgreen)
![License](https://img.shields.io/badge/License-MIT-green)

**LPU Campus Lost & Found** (Lovely Professional University, Phagwara) is a privacy-first Campus Lost & Found platform built with Next.js 14 App Router, TypeScript (strict), MongoDB/Mongoose, Sharp, Auth.js, Nodemailer, and Tailwind CSS. It solves the campus recovery paradox—showing real-time lost and found registers across LPU blocks while protecting sensitive identifying details, exact drop spots, and owner identities.

- **Live Demo Deployment**: Ready for Vercel + MongoDB Atlas + Upstash Redis + S3/R2 (`vercel.json` cron included; configure env vars in `.env.example`)
- **OpenAPI / Swagger UI**: `/api/docs` (spec at `/api/openapi.json`)
- **Threat Model**: [THREAT_MODEL.md](./THREAT_MODEL.md)
- **Performance Evidence**: [docs/PERFORMANCE.md](./docs/PERFORMANCE.md)
- **Engineering Case Study**: [CASE_STUDY.md](./CASE_STUDY.md)
- **Architecture Decision Records**: [docs/adr/](./docs/adr/)

---

## Core Capabilities

1. **Privacy-First Reporting & Sharp Image Pipeline**: Magic-byte validation, EXIF/GPS metadata stripping, WebP conversion (`orig`, `thumb`, and `blurred` public variants), and 64-bit perceptual hashing (`pHash`).
2. **AES-256-GCM Field-Level Encryption**: Found-item private details (serial numbers, lock screens, contents, exact spots) and verification questions are isolated in `ItemPrivateDetails` with per-record IVs and zero-downtime `keyVersion` rotation (`npm run jobs:rotate-keys`).
3. **Hybrid Match Suggestions**: Combines lexical Jaccard overlap, 128-dim semantic embeddings (with optional OpenAI + Atlas `$vectorSearch`), category, attributes, hierarchical location proximity, time decay, and `pHash` similarity—surfacing explainable "Why this matched" breakdowns using public DTOs only.
4. **Ownership Verification Challenges**: Normalized exact + fuzzy answer scoring, 3-attempt lockout routing to Campus Security, idempotency keys, and optimistic concurrency (`version`).
5. **Security-Supervised OTP Handover & PDF Proof**: Single-use 6-digit OTP (SHA-256 hashed, 10-min expiry, 5-attempt cap), canvas signature pad processed via Sharp, and downloadable `pdf-lib` handover proof embedding the custody-chain head hash.
6. **Tamper-Evident SHA-256 Custody Chain**: Append-only `CustodyEvent` log (`prevHash` + canonical payload SHA-256) with `verifyChain(itemId)` tampering detection.
7. **Unclaimed-Item Ageing & Disposal**: Configurable global & per-category policies, CLI/cron job (`npm run jobs:ageing`, `POST /api/jobs/ageing`), and Admin disposal approvals (`DONATED`, `RECYCLED`, `DESTROYED`, `HANDED_TO_AUTHORITY`).
8. **Public Redacted Board & Campus Map**: Blurred photos, generalized campus areas, term-redacted descriptions, cursor pagination, and OpenStreetMap/Leaflet zone hotspots.
9. **Account Security**: Enumeration-safe forgot/reset password (32-byte random SHA-256 tokens, 30-min TTL, single-use), `tokenVersion` session invalidation, rate limiting, and full `AuditLog`.
10. **Real-Time & Ops**: SSE notification stream (`/api/events/stream`), QR custody labels (`/security/labels/[itemId]`, `/scan/[token]`), PWA offline board, dark mode, `en`/`es` i18n, Recharts Admin analytics + formula-safe CSV export.

---

## Architecture Diagram

```mermaid
flowchart LR
  UI["Next.js 14 App Router UI (React, Tailwind, RHF, TanStack Query)"]
  MW["Middleware (CSP, HSTS, CORS)"]
  API["Node.js Route Handlers (Zod + RBAC Guards)"]
  SVC["Domain Services (Item, Matching, Claim, Handover, Custody, Ageing, Auth)"]
  REPO["Repositories + Explicit DTO Mappers (toPublicDTO / toSecurityDTO)"]
  DB[("MongoDB + Mongoose\nItem | ItemPrivateDetails | CustodyEvent")]
  STORE["StorageProvider (Local / S3)"]
  CACHE["Cache & Sliding-Window Rate Limiter (Redis / Memory)"]
  NOTIF["NotificationProvider (In-App + SSE + Email Stub)"]

  UI --> MW --> API --> SVC
  SVC --> REPO --> DB
  SVC --> STORE
  API --> CACHE
  SVC --> NOTIF --> UI
```

## Entity-Relationship Diagram

```mermaid
erDiagram
  User ||--o{ Item : reports
  Category ||--o{ Item : categorizes
  CampusLocation ||--o{ Item : locates
  Item ||--o| ItemPrivateDetails : encrypts
  Item ||--o{ CustodyEvent : tracks
  Item ||--o{ Match : pairs
  Item ||--o{ Claim : receives
  Claim ||--o{ VerificationAttempt : logs
  Claim ||--o| Handover : completes
  User ||--o{ Notification : receives
  User ||--o{ AuditLog : triggers
```

## Claim-to-OTP Handover Sequence

```mermaid
sequenceDiagram
  actor Claimant
  participant API as Next.js API + Services
  participant DB as MongoDB (Optimistic Concurrency)
  actor Security as Security Officer

  Claimant->>API: GET /api/items/:id/questions
  API-->>Claimant: Question prompts only (no answers)
  Claimant->>API: POST /api/items/:id/claims (answers + idempotencyKey)
  API->>DB: Score against encrypted answers, record VerificationAttempt
  API-->>Claimant: VERIFICATION_PASSED (or NEEDS_REVIEW / 3-attempt lockout)
  Security->>API: POST /api/handovers/:claimId/start
  API->>DB: Store SHA-256(6-digit OTP), 10m expiry; append HANDOVER_SCHEDULED
  API-->>Claimant: Deliver 6-digit OTP via SSE + in-app notification
  Claimant-->>Security: Reads 6-digit OTP & signs canvas pad in person
  Security->>API: POST /api/handovers/:claimId/complete (OTP + signature PNG)
  API->>DB: Atomic version lock on Item -> RETURNED; append HANDOVER_COMPLETED
  API-->>Security: Downloadable Handover Proof PDF (with signature + custodyHeadHash)
```

---

## Tech Decision Table

| Concern | Choice | Rationale & Trade-off |
| --- | --- | --- |
| Database | MongoDB + Mongoose | Dynamic item attributes, text/TTL indexes, optional Atlas Vector Search ([ADR-001](./docs/adr/001-mongodb-mongoose-over-sql.md)) |
| Custody Integrity | Append-only SHA-256 hash chain | Tamper-evident verification without blockchain latency/fees ([ADR-002](./docs/adr/002-hash-chained-custody-events.md)) |
| Private Fields | Separate collection + AES-256-GCM | Prevents accidental projection leaks; supports key rotation ([ADR-003](./docs/adr/003-field-level-aes-gcm-and-separate-collection.md)) |
| Real-Time Push | Server-Sent Events (`/api/events/stream`) | Works natively in Node route handlers without WS broker ([ADR-004](./docs/adr/004-sse-over-websockets.md)) |
| Image Processing | Sharp (WebP, EXIF strip, blur, dHash) | Fast native C++ pipeline, strips GPS/EXIF, generates pHash |
| Concurrency | Optimistic `version` + `idempotencyKey` | Prevents double-handover race conditions cleanly ([ADR-006](./docs/adr/006-optimistic-concurrency-and-idempotency.md)) |

---

## Quick Start (Local Dev)

### 1. Prerequisites
- Node.js 20+ (tested on Node v22.23.1)
- Docker & Docker Compose (or local MongoDB 7/8)

### 2. Setup & Run
```bash
cp .env.example .env
docker compose up -d
npm install
npm run seed
npm run dev
```
Open `http://localhost:3000` (Public Board at `/board`, API docs at `/api/docs`).

### Demo Credentials (Seeded by `npm run seed`)
Password for all demo accounts: `CampusUser123!` (or use the one-click Demo Mode buttons on `/login` when `DEMO_MODE=true`).

| Role | Email | Capabilities |
| --- | --- | --- |
| `MEMBER` | `student@lpu.in` / `maya@lpu.in` | Campus members (students & staff): report lost/found, view matches, submit claims, receive OTP |
| `SECURITY` | `security@lpu.in` | Intake custody, inspect private details, review claims, OTP handover + QR tags |
| `ADMIN` | `admin@lpu.in` | Full access + taxonomy, ageing/disposal, user roles, analytics, audit logs, system ops |

---

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `AUTH_SECRET` | Yes | Auth.js JWT signing secret (32+ chars) |
| `FIELD_ENCRYPTION_KEYS` | Yes | Comma-separated `version=64hex` keys for AES-256-GCM |
| `FIELD_ENCRYPTION_ACTIVE_VERSION` | Yes | Active encryption key version (e.g. `v1`) |
| `STORAGE_PROVIDER` | No | `local` (default) or `s3` |
| `LOCAL_STORAGE_DIR` | No | Local upload folder (default `.data/uploads`) |
| `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | If `s3` | S3/R2/MinIO storage configuration |
| `REDIS_URL` | No | Upstash/Redis URL for distributed rate limiting & board caching |
| `CRON_SECRET` | Yes | Bearer secret protecting `/api/jobs/ageing` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | For real email OTPs | SMTP server (e.g. Gmail `smtp.gmail.com:587` + App Password) for forgot-password OTP & notification emails (uses Ethereal preview in `development` when unset) |
| `OPENAI_API_KEY` | No | Optional embedding API key (local 128-dim semantic fallback when unset) |
| `SENTRY_DSN` | No | Optional Sentry error-reporting DSN |

---

## API Summary

- **Health**: `GET /api/health`, `GET /api/ready`, `GET /api/docs`, `GET /api/openapi.json`
- **Auth & Security**: `POST /api/auth/register`, `POST /api/auth/forgot-password`, `GET|POST /api/auth/reset-password`, `POST /api/auth/change-password`, `POST /api/auth/verify-email`, `GET /api/auth/me`
- **Public Board & Map**: `GET /api/public/board`, `GET /api/public/items/[id]`, `GET /api/public/map`, `GET /api/files/[...key]`
- **Reporting & Matches**: `POST /api/uploads`, `GET|POST /api/items`, `GET /api/items/mine`, `GET /api/items/[id]`, `GET /api/matches`, `PATCH /api/matches/[id]`
- **Claims & Handover**: `GET /api/items/[id]/questions`, `POST /api/items/[id]/claims`, `GET /api/claims`, `GET /api/claims/mine`, `POST /api/claims/[id]/review`, `POST /api/handovers/[claimId]/start`, `POST /api/handovers/[claimId]/complete`, `GET /api/handovers/[claimId]/proof`
- **Custody & QR**: `GET|POST /api/custody/[itemId]`, `GET /api/items/[id]/qr`, `GET /api/scan/[token]`
- **Admin & Jobs**: `GET|POST /api/categories`, `GET|POST /api/locations`, `GET|POST /api/admin/ageing-policies`, `POST /api/jobs/ageing`, `POST /api/admin/items/[id]/dispose`, `GET /api/admin/analytics`, `GET /api/admin/export/csv`, `GET|PATCH /api/admin/users`, `GET /api/admin/audit-logs`, `GET|POST /api/admin/system`

---

## Testing, Security & Performance Metrics

- **Unit & Integration Tests (Vitest)**: `npm run test:coverage`
  - **23 tests across 11 suites passing**
  - **Services Coverage**: **86.54%** lines/statements (exceeds 80% target); Models **100%**; Validators **94.28%**; Repositories **91.05%**
- **E2E Tests (Playwright)**: `tests/e2e/core-flows.spec.ts` (3 critical flows passing: full OTP + signature + PDF handover, public board redaction, RBAC denial)
- **Local Production HTTP Benchmark** (`node scripts/bench-local.mjs`):
  - `GET /api/public/board?limit=12`: **272.2 RPS**, **p95 = 63.78 ms**, 0 errors
  - `GET /api/health`: **198.6 RPS**, **p95 = 129.19 ms**, 0 errors
  - `GET /api/public/map`: **146.1 RPS**, **p95 = 118.93 ms**, 0 errors
- **MongoDB Query Plans**: All primary queries verified as `IXSCAN` / `EXPRESS_IXSCAN` in [docs/PERFORMANCE.md](./docs/PERFORMANCE.md).
- **Real-Time & Deployment Limitation**: SSE streams (`/api/events/stream`, `/api/public/stream`), `notificationBus`, and the in-memory fallback rate limiter/cache only operate on a single stateful server instance. On multi-instance serverless platforms (e.g., Vercel), configure `REDIS_URL` for distributed rate limiting/caching and add Redis Pub/Sub to fan out SSE events across instances.
