# Security Specification & Payload-First TDD

## 1. Data Invariants
- Every document ID (`institutionId`, `userId`, `subjectId`, `bankId`, `uid`) must match `^[a-zA-Z0-9_-]+$` and be <= 128 chars.
- Only verified authenticated users (`request.auth.token.email_verified == true`) can perform privileged reads or writes.
- Only Admin (`choirul80@gmail.com` or verified doc in `/admins/{uid}`) can activate, suspend, change role, or delete records in `/users/{userId}`. Verified non-admin users may self-register only with `role == 'teacher'`, `status == 'pending'`, matching verified `authEmail()`, and valid `phone`.
- Users cannot escalate their own `role` or reactivate a `pending`/`suspended` account via `/member_sessions/{uid}` or `/users/{userId}` because `member_sessions` rules verify `get(/databases/$(database)/documents/users/$(user_doc_id)).data.status == 'active'` and matching verified email.
- Every `Subject` and `QuestionBank` write requires an active member or Admin, validates `created_by == request.auth.uid`, validates `createdAt == request.time`, and enforces strict `affectedKeys().hasOnly(...)` on update.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write to `/users/{userId}` -> DENIED (`request.auth == null`).
2. Self-elevation on `/users/{userId}` by teacher changing `role: "admin"` or `status: "active"` -> DENIED (create enforces `role == 'teacher'` & `status == 'pending'` for non-admin; update requires `isAdmin()` for role/status).
3. Pending or suspended user attempting to create `/member_sessions/{uid}` with `status: "active"` -> DENIED (`get(/users/...).data.status == 'active'` fails).
4. Spoofed email user with `email_verified: false` claiming admin email -> DENIED (`email_verified == true` required).
5. Shadow field injection (`{ ..., isSuperAdmin: true }`) on `/subjects/{subjectId}` -> DENIED (`keys().hasOnly(...)` rejects extra fields).
6. Oversized document ID (>128 chars) or invalid characters (`../hack`) -> DENIED (`isValidId` fails).
7. Teacher reading another user's `/users/{otherId}` PII document -> DENIED (`email == request.auth.token.email.lower()` fails).
8. Blanket `list` scraping on `/users` by non-admin -> DENIED (`resource.data.email == request.auth.token.email.lower()` enforced).
9. Modifying immutable `createdAt` or `created_by` on `/question_banks/{bankId}` -> DENIED (`affectedKeys().hasOnly(...)` + immutability check).
10. Injecting fake client timestamp (`createdAt: "2020-01-01"`) -> DENIED (`createdAt == request.time` enforced).
11. Unbounded `questions` array (> 30 items) on `/question_banks/{bankId}` -> DENIED (`questions.size() <= 30` enforced).
12. Deleting a `/question_banks/{bankId}` owned by another teacher by non-admin -> DENIED (`existing().created_by == request.auth.uid || isAdmin()`).
13. Reading or listing another user's `/question_banks/{bankId}` by non-admin -> DENIED (`existing().created_by == request.auth.uid || isAdmin()` enforced on `get` and `list`).
14. Writing or reading another user's `/school_profiles/{otherUid}` -> DENIED (`request.auth.uid == uid` enforced).
15. Non-admin creating/updating `/dashboard_resources/{resourceId}`, or injecting `javascript:` URL -> DENIED (`isAdmin()` and `^https?://.+` enforced).
16. Self-registration attempting to register another person's email (`incoming().email != authEmail()`) -> DENIED (`incoming().email == authEmail()` enforced).
17. Writing or reading another user's `/user_preferences/{otherUid}`, or injecting `javascript:` URL -> DENIED (`request.auth.uid == uid` and numeric or `^https?://` check enforced).
