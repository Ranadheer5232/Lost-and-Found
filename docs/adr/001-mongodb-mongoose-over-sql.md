# ADR-001: MongoDB + Mongoose for Domain Persistence

- **Status**: Accepted
- **Context**: Lost and found items span diverse categories (electronics, keys, apparel, IDs) with evolving optional attributes, need full-text search, automated TTL expiry for security tokens, and optional semantic vector search.
- **Decision**: Use MongoDB with Mongoose models, strict Zod validation at the API boundary, compound indexes for public board filtering, text indexes for keyword search, and TTL indexes on `PasswordResetToken` and `EmailVerificationToken`.
- **Trade-offs**: Joins across collections (`Item` + `Category` + `CampusLocation`) require explicit batching in services instead of SQL foreign-key joins, which we keep fast and bounded via `Map` lookups and cursor pagination.
