# Case Study: Engineering a Privacy-First Campus Lost & Found Platform

## The Problem
Most campus lost-and-found portals rely on spreadsheets or public message boards that inadvertently create a **fraud and privacy paradox**:
1. If you publish full photos, serial numbers, and exact room locations so the owner can recognize their item, anyone can walk up to the desk and describe those exact details to steal it.
2. If you hide everything behind a closed desk, legitimate owners never discover their items were found, causing storage rooms to overflow until items are discarded.
3. Without a formal custody record, disputes arise over who held a high-value laptop or wallet and whether proper identity checks occurred before release.

## Design Constraints
- **Zero private-detail leakage** across unauthenticated pages, match suggestions, search endpoints, and logs.
- **Role-scoped authorization** (`STUDENT`, `STAFF`, `SECURITY`, `ADMIN`) enforced strictly in server-side guards.
- **Tamper-evident custody accountability** without the operational overhead of running a distributed ledger.
- **Seamless local development & cloud readiness** (`docker compose` locally; Vercel + MongoDB Atlas + Upstash Redis + S3 in production).

## Architectural Trade-offs & Key Decisions

### 1. Structural Isolation + Field-Level AES-256-GCM Encryption
Rather than relying solely on Mongoose `.select("-privateDetails")` (which is easy to forget in future queries or aggregations), we placed all hidden identifying details and verification answers into a dedicated `ItemPrivateDetails` collection encrypted with AES-256-GCM (unique 12-byte IV + `keyVersion` per record). Public endpoints only read `Item` and map every response through `toPublicDTO`, while Sharp strips EXIF/GPS metadata and produces a 320px blurred WebP variant for the public board.

### 2. Fuzzy Ownership Challenges with Abuse Lockout
Exact string comparison rejects legitimate owners who type `"nasa sticker"` instead of `"NASA worm sticker"`. We built a normalized answer pipeline combining SHA-256 exact match with Levenshtein + token-overlap fuzzy scoring (`FUZZY` vs `EXACT` per question), capped at 3 attempts per claimant per item before locking out and routing to Security for human review.

### 3. Optimistic Concurrency on Handovers
In a busy campus security office, two claims could pass verification for the same item or an officer could double-submit a handover form. Using monotonic `version` fields on `Item` and `Claim` inside atomic `findOneAndUpdate` guards—paired with `idempotencyKey` tracking—ensures only one handover can ever complete for an item, verified by a concurrent race test.

### 4. SHA-256 Hash-Chained Custody & Signed PDF Receipts
Every state transition (`REPORTED_FOUND` -> `RECEIVED_BY_SECURITY` -> `VERIFIED` -> `HANDOVER_COMPLETED` / `DISPOSED`) appends an immutable `CustodyEvent` whose `hash` binds its canonical JSON payload to `prevHash`. When Security completes a handover with a single-use 6-digit OTP and canvas signature, `pdf-lib` seals a downloadable PDF receipt embedding the signature and custody head hash.

## Challenges Solved During Implementation
- **Trailing punctuation in answer normalization**: Unit testing caught that stripping punctuation before trimming left trailing spaces in normalized exact-match hashes—resolved by trimming post-normalization.
- **Non-blocking E2E orchestration on Windows**: Running synchronous `execSync` alongside `MongoMemoryServer` starved `mongod`'s stdout pipe buffer; switching to async `spawn` orchestration enabled deterministic 13-second Playwright E2E runs.

## What I Would Do Next
1. Bridge `notificationBus` SSE events over Redis Pub/Sub for horizontal multi-region scaling.
2. Anchor daily custody chain head hashes to an external WORM S3 bucket (Object Lock) to protect against privileged DB tampering.
3. Add automated OCR/barcode extraction on intake photos (stored strictly inside `ItemPrivateDetails`) to speed up Security intake.
