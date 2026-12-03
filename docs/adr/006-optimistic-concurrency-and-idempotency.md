# ADR-006: Optimistic Concurrency & Idempotency Keys Over Distributed Locks

- **Status**: Accepted
- **Context**: Two claimants could pass verification for the same found item and Security officers or retrying clients could trigger concurrent claim submissions or simultaneous handovers.
- **Decision**: Include a monotonic `version` field on `Item` and `Claim` checked atomically via `findOneAndUpdate({ _id, version }, { $inc: { version: 1 } })`, enforce unique `(itemId, claimantId)` claim constraints, and support `idempotencyKey` on claim and handover endpoints.
- **Trade-offs**: Conflicting concurrent callers receive HTTP `409 Conflict` and must refresh rather than silently queuing, which is safer and clearer for supervised physical handovers.
