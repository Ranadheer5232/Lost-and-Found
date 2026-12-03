# ADR-004: Server-Sent Events (SSE) Over WebSockets

- **Status**: Accepted
- **Context**: Users need instant notifications for match suggestions, claim updates, and handover OTP issuance. Next.js App Router serverless/Node route handlers do not natively host stateful WebSocket servers on platforms like Vercel without an external socket broker.
- **Decision**: Implement unidirectional real-time push via `/api/events/stream` (`text/event-stream`) backed by an internal `EventEmitter` bus (`notificationBus`).
- **Trade-offs**: In multi-instance serverless deployments, cross-instance events should be bridged via Redis Pub/Sub; single-node and local deployments work out of the box with zero extra infrastructure.
