# Security Specification — Apex Dash

## 1. Data Invariants
1. **Owner-Only Profiles (`/users/{userId}`)**: Only the verified owner (`request.auth.uid == userId`) can read, create, or update their private profile containing email. `uid` and `createdAt` are immutable.
2. **Owner-Only Garages (`/garages/{userId}`)**: Only the verified owner can read, create, or update their vehicle customization. `ownerId` and `createdAt` are immutable.
3. **Immutable Public Leaderboard (`/leaderboard/{entryId}`)**: Publicly readable without PII (no email). Only verified signed-in users can create entries matching their own `ownerId`, with strict server timestamps (`request.time`), realistic bounds on `finishTimeMs` (15,000–600,000 ms), `topSpeedKmh` (50–520), `score` (1–50,000), and `placement` (1–8). Updates and deletes are denied from client SDKs except owner deleting their own record.
4. **No Shadow Fields**: Every write validates exact required and allowed key sets (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update).

## 2. Adversarial Payloads (Dirty Dozen)
1. **Identity Spoof (Profile)**: `users/alice` written by `bob` -> `PERMISSION_DENIED`.
2. **Shadow Field Injection (Garage)**: `garages/alice` with `isAdmin: true` -> `PERMISSION_DENIED`.
3. **Email Spoof**: Write with `email_verified: false` -> `PERMISSION_DENIED`.
4. **PII Leak**: `bob` reading `users/alice` -> `PERMISSION_DENIED`.
5. **UID Poisoning**: `leaderboard/x` created with `ownerId: "victim"` -> `PERMISSION_DENIED`.
6. **Impossibly Fast Time**: `leaderboard/x` with `finishTimeMs: 500` -> `PERMISSION_DENIED`.
7. **Speed Hack**: `leaderboard/x` with `topSpeedKmh: 9999` -> `PERMISSION_DENIED`.
8. **Score Overflow**: `leaderboard/x` with `score: 9999999` -> `PERMISSION_DENIED`.
9. **Timestamp Forgery**: `leaderboard/x` with client-chosen `createdAt` -> `PERMISSION_DENIED`.
10. **ID Poisoning**: `leaderboard/` doc ID exceeding 128 chars or containing symbols -> `PERMISSION_DENIED`.
11. **Invalid Paint Color**: `garages/alice` with `paintColor: "javascript:alert(1)"` -> `PERMISSION_DENIED`.
12. **Tampering Leaderboard History**: `update` on existing `leaderboard/entry1` -> `PERMISSION_DENIED`.
