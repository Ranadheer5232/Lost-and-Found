# Contributing to CampusVerify

Thank you for contributing! Please follow these engineering standards:

## Branch & Commit Conventions
- Use Conventional Commits (enforced by `.husky/commit-msg`):
  - `feat(claims): add fuzzy tolerance option`
  - `fix(auth): trim normalized answer before hashing`
  - `docs(adr): document SSE transport choice`

## Local Setup & Checks
1. Copy `.env.example` to `.env` and start MongoDB (`docker compose up -d` or local `mongod`).
2. Install dependencies: `npm install`
3. Before opening a PR, verify:
   - `npm run format:check`
   - `npm run lint`
   - `npm run typecheck`
   - `npm run test:coverage`
   - `npm run build`

## Security Rules
- Never log passwords, reset tokens, OTPs, or expected verification answers.
- Never serialize `ItemPrivateDetails` into public DTOs or match payloads.
- All route handlers must use `withApiHandler`, `requireAuth`/`requireRole`, and Zod schemas.
