# Changelog

All notable changes to CampusVerify are documented in this file.

## [1.0.0] - 2026-11-29
### Added
- Layered Next.js 14 App Router + TypeScript strict backend (`route -> service -> repository -> Mongoose`).
- Auth.js credentials authentication with `bcryptjs`, role-based access control (`STUDENT`, `STAFF`, `SECURITY`, `ADMIN`), forgot/reset/change password, email verification, and session invalidation via `tokenVersion`.
- Sharp image pipeline (magic-byte check, EXIF/GPS stripping, WebP original/thumb/blurred variants, 64-bit perceptual `pHash`).
- AES-256-GCM field-level encryption in isolated `ItemPrivateDetails` collection with key rotation script (`npm run jobs:rotate-keys`).
- Hybrid matching engine (`lexical` + local 128-dim semantic embeddings + Atlas Vector Search adapter + `pHash` image similarity) with score breakdown UI.
- Ownership verification challenge workflow (exact + fuzzy tolerance, 3-attempt lockout, idempotency, optimistic concurrency).
- Security-supervised handover wizard (single-use 6-digit OTP, canvas signature pad, downloadable `pdf-lib` proof receipt).
- Append-only SHA-256 hash-chained `CustodyEvent` timeline with `verifyChain(itemId)` tampering detection.
- Unclaimed-item ageing policies, CLI/cron sweep (`npm run jobs:ageing`, `/api/jobs/ageing`), and Admin disposal approval.
- Public redacted board (`/board`, `/board/[id]`), generalized campus hotspot Leaflet map, SSE real-time notifications, QR custody tags (`/scan/[token]`), PWA manifest/service worker, dark mode, and `en`/`es` i18n.
- OpenAPI 3 spec + Swagger UI at `/api/docs`, Pino structured logging, Sentry adapter, `THREAT_MODEL.md`, `docs/PERFORMANCE.md`, k6 load test script, ADRs, and CI/CD workflow.
