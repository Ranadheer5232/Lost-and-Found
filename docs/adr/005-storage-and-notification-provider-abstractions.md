# ADR-005: Pluggable Provider Interfaces with Zero-Dependency Local Fallbacks

- **Status**: Accepted
- **Context**: Production deployments use S3/R2 object storage, Upstash Redis, and transactional email, whereas local development and CI tests must run reliably with `docker compose` or standalone `npm run dev`.
- **Decision**: Define narrow interfaces for `StorageProvider` (`local` | `s3`), `NotificationProvider` (DB + SSE + email stub), `RateLimiter` (Redis sliding-window with in-memory fallback), and cache (`Redis` with short-TTL memory fallback).
- **Trade-offs**: In-memory fallbacks are per-process and non-persistent, so production multi-replica deployments must configure `REDIS_URL` and `STORAGE_PROVIDER=s3`.
