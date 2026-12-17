# Security Specification — AppStore Pro

## 1. Data Invariants

1. **Public Catalog Visibility**: Only documents in `/apps/{appId}` with `published == true` are readable (`get` / `list`) by non-admin visitors. Unpublished drafts are strictly restricted to verified admins (`isAdmin()`).
2. **Admin-Only APK Management**: Only verified admins (`request.auth.token.email_verified == true` and (`request.auth.token.email == 'evralad@gmail.com'` or `/admins/{uid}` exists)) can create, modify metadata/APK files, or delete documents in `/apps/{appId}`.
3. **Identity Integrity on Ratings & Comments**: Users can only create or update ratings at `/apps/{appId}/ratings/{userId}` where `{userId} == request.auth.uid` and `data.userId == request.auth.uid`. Comments at `/apps/{appId}/comments/{commentId}` must satisfy `data.userId == request.auth.uid`.
4. **Parent Existence & Atomicity**: Ratings and comments cannot be orphaned—`/apps/{appId}` must exist and be `published == true` (or user is admin). Aggregated counters on `/apps/{appId}` (`ratingSum`, `ratingCount`, `averageRating`, `commentsCount`, `downloadsCount`) can only be updated by non-admins through strictly bounded action rules (and atomically checked with `existsAfter` when rating).
5. **PII Isolation**: Zero PII (`email`, `phone`, `address`) is stored in `/apps`, `/ratings`, or `/comments`.
6. **Temporal Integrity & Immutability**: `createdAt` and `createdBy` are immutable after creation and validated against `request.time`.

## 2. Dirty Dozen Adversarial Payloads

1. **Shadow Field Injection on App Create**: Admin or user attempts to create `/apps/evil` with extra field `isVerifiedSystem: true`. Rejected by `hasOnly`.
2. **Non-Admin App Creation**: Authenticated standard user attempts to publish a malicious APK in `/apps/malware`. Rejected by `isAdmin()`.
3. **Email Spoofing (Unverified Admin Email)**: User with `email == 'evralad@gmail.com'` and `email_verified == false` attempts admin write. Rejected by `email_verified == true`.
4. **Draft Enumeration via List Query**: Non-admin executes a `list` query on `/apps` without filtering `published == true`. Rejected by `allow list: if existing().published == true || isAdmin()`.
5. **Rating Spoofing (Another User's UID)**: User A attempts to write `/apps/app1/ratings/userB` with `userId: 'userB'`. Rejected by `request.auth.uid == userId && data.userId == request.auth.uid`.
6. **Out-of-Bounds Rating Score**: User submits `score: 99` or `score: 0` in `/apps/app1/ratings/userA`. Rejected by `score >= 1 && score <= 5`.
7. **Orphaned Rating / Comment**: User submits rating under `/apps/nonexistent_app/ratings/userA`. Rejected by `exists(/databases/$(database)/documents/apps/$(appId))`.
8. **Privilege Escalation on App Update**: Standard user attempts to update `apkUrl` or `published` on `/apps/app1` to hijack downloads. Rejected by `affectedKeys().hasOnly(...)` action partitioning.
9. **Rating Counter Manipulation Without Rating Doc**: Standard user updates `ratingCount: 9999` on `/apps/app1` without creating/updating `/apps/app1/ratings/$(request.auth.uid)`. Rejected by `existsAfter(...)` and delta bounds.
10. **Comment Resource Poisoning (1MB Text)**: User submits a 50,000-character comment text. Rejected by `data.text.size() <= 1000`.
11. **Path Variable ID Poisoning**: User attempts to read/write `/apps/invalid$id!with*badchars`. Rejected by `isValidId(appId)`.
12. **Self-Assigned Admin Role**: Standard user attempts to write `/admins/$(request.auth.uid)` with `{ role: 'admin' }`. Rejected by `allow write: if false` (or super-admin only).
