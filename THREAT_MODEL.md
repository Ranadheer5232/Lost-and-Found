# Threat Model — CampusVerify Lost & Found Platform

This document analyzes security threats against CampusVerify using the **STRIDE** methodology and maps each threat to concrete server-side mitigations and automated verification tests.

## Assets & Trust Boundaries

1. **Primary Sensitive Assets**:
   - `ItemPrivateDetails` (serial numbers, lock-screen wallpapers, engravings, exact drop spots, verification answers/hashes)
   - Handover 6-digit OTPs & Password Reset Tokens
   - `CustodyEvent` SHA-256 hash chain
   - User credentials (`passwordHash`) & session tokens (`tokenVersion`)
2. **Trust Boundaries**:
   - Public Unauthenticated Internet <-> Next.js App / Public Board API
   - Authenticated Student/Staff <-> Security/Admin Consoles
   - Application Server <-> Encrypted MongoDB Collections & Object Storage

---

## STRIDE Threat Matrix

| ID | Category | Threat Description | Mitigation | Automated Verification |
| --- | --- | --- | --- | --- |
| T-01 | **Information Disclosure** | Leakage of private item details, exact room/spot, or reporter identity via public board, match suggestions, or item detail endpoints. | Private fields stored in separate `ItemPrivateDetails` collection encrypted with AES-256-GCM (per-record 12B IV + `keyVersion`). Explicit `toPublicDTO` & `toSecurityDTO` mappers, regex + term redaction (`redactSensitiveText`), blurred WebP variants for public view, generalized map centroids. | `phase3-reporting-images.test.ts`, `phase4-matching.test.ts`, `phase8-public-board.test.ts`, E2E `(b)` |
| T-02 | **Spoofing** | User enumeration via forgot-password endpoint or brute-force guessing of reset tokens / 6-digit handover OTPs. | Forgot-password always returns identical generic message; reset tokens are 32-byte random, stored as SHA-256 hash with 30m TTL, single-use, rate-limited (5/hr email+IP, 10/hr verify). Handover OTP is SHA-256 hashed, `timingSafeEqual`, 10m expiry, 5-attempt lockout, rate-limited. | `phase2-auth-rbac.test.ts`, `phase6-handover-custody.test.ts` |
| T-03 | **Elevation of Privilege** | Student/Staff accessing Security/Admin routes, or stale JWT remaining valid after password reset or role demotion. | Central `requireRole` / `assertOwnerOrRole` server guards on every route; `tokenVersion` and `passwordChangedAt` validated against DB in Auth.js JWT callback and `getSessionActor()`; `tokenVersion` incremented on password change/reset and user role/active updates. | `phase2-auth-rbac.test.ts`, `phase14-security-hardening.test.ts`, E2E `(c)` |
| T-04 | **Tampering** | Altering or deleting historical custody records to conceal mishandling or unauthorized release. | Append-only `CustodyEvent` collection with zero PUT/PATCH/DELETE API endpoints; each record stores `prevHash` and SHA-256 `hash` over canonical payload + `prevHash`; `verifyChain(itemId)` detects sequence gaps, `prevHash` breaks, and payload tampering. | `phase6-handover-custody.test.ts` |
| T-05 | **Tampering / DoS** | Malicious file upload (SVG/XSS, spoofed MIME, EXIF GPS leak, path traversal in storage keys). | Magic-byte signature validation (JPEG/PNG/WebP), 5 MB cap, Sharp WebP re-encoding stripping all EXIF/GPS/XMP tags, UUID randomized filenames, `LocalStorageProvider` canonical prefix traversal guard, `X-Content-Type-Options: nosniff`. | `phase3-reporting-images.test.ts`, `phase14-security-hardening.test.ts` |
| T-06 | **Tampering / Repudiation** | Concurrent double-claim/handover race condition or NoSQL operator injection (`$where`, `$gt`). | Optimistic concurrency (`version` field) on `Item` & `Claim` atomic `findOneAndUpdate`; idempotency keys on claim & handover endpoints; recursive `stripNoSqlOperators` + strict Zod validation; scrubbed `AuditLog` trail. | `phase2-auth-rbac.test.ts`, `phase5-encryption-claims.test.ts`, `phase6-handover-custody.test.ts` |
| T-07 | **Tampering (Client)** | Spreadsheet formula injection (`=CMD(...)`) in Admin CSV exports or XSS/clickjacking. | `escapeCsvCell` prefixes `= + - @ \t \r` with `'`; strict CSP (`frame-ancestors 'none'`), HSTS, `X-Frame-Options: DENY`, and origin-checked CORS in `src/middleware.ts`. | `phase9-admin-analytics.test.ts`, `phase14-security-hardening.test.ts` |
