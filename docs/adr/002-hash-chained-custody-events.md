# ADR-002: Append-Only SHA-256 Hash-Chained Custody Events

- **Status**: Accepted
- **Context**: Campus Security requires verifiable, tamper-evident proof of every custody transition from intake through handover or disposal without operational complexity or gas fees of an external blockchain.
- **Decision**: Store `CustodyEvent` documents in an append-only collection (no PUT/PATCH/DELETE endpoints) where each event links to `prevHash` and stores `hash = SHA-256(canonicalJson(eventPayload) + "|" + prevHash)`. Provide `verifyChain(itemId)` to detect sequence gaps or payload tampering.
- **Trade-offs**: Does not prevent a DBA with direct database write access from truncating the tail of the chain unless head hashes are periodically anchored externally (e.g., handover PDF receipt or external WORM audit sink).
