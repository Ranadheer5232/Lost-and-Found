# ADR-003: Separate Collection & Field-Level AES-256-GCM Encryption

- **Status**: Accepted
- **Context**: Found item reports include sensitive identifying details (serial numbers, lock-screen wallpapers, engravings, exact drop spots) and verification questions that must never leak to public APIs or accidental `SELECT *` projections.
- **Decision**: Isolate private fields into `ItemPrivateDetails` (separate collection), encrypt payloads with AES-256-GCM using a random 12-byte IV per record and `keyVersion` metadata (enabling zero-downtime key rotation), and enforce explicit `toPublicDTO` / `toSecurityDTO` mappers.
- **Trade-offs**: Encrypted fields cannot be indexed or queried directly in MongoDB, which is acceptable because private details are only decrypted by `itemId` for `SECURITY`/`ADMIN` inspection or during claim verification.
