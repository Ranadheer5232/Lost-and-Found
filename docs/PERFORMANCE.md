# Performance & Scalability Evidence

## 1. MongoDB Index Strategy & `explain("executionStats")` Validation

All primary operational and public queries are backed by compound, text, or unique indexes. Verified directly via `npx tsx scripts/explain-indexes.ts` against MongoDB 8.3.4:

| Query | Index Used | Winning Plan Stage | Keys Examined | Docs Examined | Returned | Exec Time |
| --- | --- | --- | --- | --- | --- | --- |
| Public Board Filter (`type + status + categoryId + occurredAt`) | `type_1_status_1_categoryId_1_occurredAt_-1` | `IXSCAN` -> `FETCH` -> `LIMIT` | 4 | 4 | 4 | 3 ms |
| Item Text Search (`$text: { $search: "MacBook" }`) | `item_text_search` | `IXSCAN` -> `FETCH` -> `TEXT_MATCH` | 7 | 7 | 7 | 1 ms |
| Custody Timeline (`itemId + sequence`) | `itemId_1_sequence_1` (Unique) | `IXSCAN` -> `FETCH` | 2 | 2 | 2 | 1 ms |
| Claim Uniqueness Lookup (`itemId + claimantId`) | `itemId_1_claimantId_1` (Unique) | `IXSCAN` -> `FETCH` | 0 | 0 | 0 | 0 ms |
| User Email Lookup (`email`) | `email_1` (Unique) | `EXPRESS_IXSCAN` | 1 | 1 | 1 | 0 ms |

### Sample `explain("executionStats")` Output (Public Board Compound Filter)

```json
{
  "query": "Public Board Filter (type+status+categoryId+occurredAt)",
  "executionTimeMillis": 3,
  "nReturned": 4,
  "totalKeysExamined": 4,
  "totalDocsExamined": 4,
  "winningPlan": {
    "stage": "LIMIT",
    "limitAmount": 12,
    "inputStage": {
      "stage": "FETCH",
      "inputStage": {
        "stage": "IXSCAN",
        "indexName": "type_1_status_1_categoryId_1_occurredAt_-1"
      }
    }
  }
}
```

## 2. Caching, Cursor Pagination & Media Optimization

- **Cursor-based pagination** (`_id < cursor`, sorted descending) eliminates `O(N)` `skip()` degradation on large boards.
- **Short-TTL cache (`src/server/providers/cache.ts`)** caches `/api/public/board` query responses for 30s in Redis (when `REDIS_URL` is configured) or in-memory fallback.
- **Sharp image pipeline** downscales originals to max 1600px WebP and generates 400px thumbnails + 320px blurred public variants with `loading="lazy"`.

## 3. Load Testing (`k6` & Local HTTP Benchmark)

- **k6 script**: [`tests/load/k6-board-and-claim.js`](../../tests/load/k6-board-and-claim.js) defines ramping VUs (up to 50 VUs) for public board browsing + claim/health probing with `p95 < 350ms` and `< 1%` error thresholds (`k6 run tests/load/k6-board-and-claim.js`).
- **Observed Local Production Build Benchmark** (`node scripts/bench-local.mjs` against `next start` + seeded MongoDB):

| Endpoint | Requests | Concurrency | Errors | Throughput (RPS) | p50 (ms) | p95 (ms) | p99 (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /api/health` | 200 | 20 | 0 | 198.6 | 93.97 | 129.19 | 155.38 |
| `GET /api/public/board?limit=12` | 150 | 15 | 0 | 272.2 | 51.32 | 63.78 | 64.69 |
| `GET /api/public/map` | 150 | 15 | 0 | 146.1 | 101.91 | 118.93 | 140.04 |
