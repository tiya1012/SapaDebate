# Security Specification (Firestore Rules)

## 1. Data Invariants
- Documents in `debates/{debateId}` and `news_analyses/{analysisId}` contain non-PII parliamentary debate and news summaries readable on the landing dashboard with bounded `list` queries (`request.query.limit <= 100`), while all writes require a verified Gmail account (`request.auth != null && request.auth.token.email_verified == true`).
- Creating a record requires `ownerId == request.auth.uid`; updating requires `existing().ownerId == request.auth.uid || isAdmin()` while keeping `ownerId` and `createdAt` immutable.
- Only verified Admin (`vvajratiya@gmail.com` with `email_verified == true`) can delete records in `debates/{debateId}` or `news_analyses/{analysisId}`. Regular users cannot delete records.
- `site_stats/visitors` contains strictly non-PII numeric counters (`totalVisits`, `uniqueUsers`, `updatedAt`). Landing page sessions may increment `totalVisits` by `0` or `1` per request; only verified Gmail accounts may increment `uniqueUsers` by `1`.
- `users/{userId}` stores PII (`email`), activity counters, and cumulative token/cost metrics (`totalPromptTokens`, `totalOutputTokens`, `totalTokens`, `totalCostUsd`). Only the owning user or verified admin can `get`; only admin can `list`. Users cannot escalate their own `role` to `admin` or mutate `uid`/`email`/`firstLoginAt`.
- `usage_logs/{logId}` is append-only (`create` only, no `update` or `delete`) with per-action token and estimated USD cost fields (`model`, `promptTokens`, `outputTokens`, `totalTokens`, `estimatedCostUsd`). `userId` must match `request.auth.uid` and `userEmail` must match `request.auth.token.email`. Only the owner or verified admin can `get`/`list`.
- Document IDs must pass `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
- `createdAt`, `updatedAt`, `firstLoginAt`, and `lastActiveAt` are strictly validated against server `request.time`.

## 2. Adversarial Payloads Blocked
1. Unauthenticated read/write on user data (`request.auth == null`) -> `PERMISSION_DENIED`
2. Unverified email account write (`email_verified == false`) -> `PERMISSION_DENIED`
3. Regular user attempting to delete a debate or news analysis record -> `PERMISSION_DENIED`
4. Spoofed admin email without `email_verified == true` -> `PERMISSION_DENIED`
5. Regular user self-assigning `role: "admin"` on `users/{uid}` create or escalating `role` on update -> `PERMISSION_DENIED`
6. Non-admin `list` or cross-user `get` on `users` or `usage_logs` (PII leak) -> `PERMISSION_DENIED`
7. Visitor counter tampering (resetting `totalVisits` to 0 or incrementing by +1000) -> `PERMISSION_DENIED`
8. Usage log forgery (`userId != request.auth.uid`, `userEmail != request.auth.token.email`, or negative tokens/cost) -> `PERMISSION_DENIED`
9. Mutating or deleting immutable `usage_logs/{logId}` -> `PERMISSION_DENIED`
10. Shadow field injection (`extraField: "hack"`) -> `PERMISSION_DENIED` (`hasOnly` check)
11. Oversized ID poisoning (`docId` > 128 chars or containing `/`, `.`) -> `PERMISSION_DENIED`
12. Client-forged `createdAt` or `updatedAt` timestamp -> `PERMISSION_DENIED`
