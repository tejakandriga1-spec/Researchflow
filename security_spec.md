# ResearchFlow AI — Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/users/{userId}` document is readable and writable exclusively by `request.auth.uid == userId`.
2. **Project Ownership**: Every `/researchProjects/{projectId}` document belongs to an immutable `ownerId == request.auth.uid`. Cross-user reads, updates, listings, or deletions are strictly forbidden.
3. **Subcollection Master Gate**: Every `/researchProjects/{projectId}/artifacts/{artifactId}` document verifies parent ownership via `get(/databases/$(database)/documents/researchProjects/$(projectId)).data.ownerId == request.auth.uid`, and enforces `incoming().projectId == projectId` and `incoming().ownerId == request.auth.uid`.
4. **Immutable Ownership & Timestamps**: `ownerId`, `projectId`, `uid`, and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
5. **Bounded Text & Strict Allowlists**: Every string enforces a `.size()` limit; every `create` validates exact `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` validates `affectedKeys().hasOnly(...)`.
6. **PII Isolation**: User email addresses are stored exclusively inside `/users/{userId}`, never exposed in public collections or shared listings.

## 2. The "Dirty Dozen" Attack Payloads (All MUST Return PERMISSION_DENIED)
1. Unauthenticated read of `/researchProjects/{projectId}`.
2. Cross-user `get` of User A's `/users/{userA}` profile by User B.
3. Cross-user `list` query on `/researchProjects` without filtering `ownerId == request.auth.uid`.
4. Creating a project with spoofed `ownerId: "victim-uid"`.
5. Updating a project to inject a shadow field (`isAdmin: true`).
6. Mutating immutable `ownerId` or `createdAt` on an existing project.
7. Creating a project with a 5KB junk string as `projectId`.
8. Writing an artifact under `/researchProjects/{userAProject}/artifacts/lead` as User B.
9. Creating an artifact with an unauthorized `artifactId` (`"hacked"`).
10. Setting a client-forged past/future `createdAt` timestamp instead of `request.time`.
11. Inserting an invalid `status` enum value (`"godmode"`).
12. Deleting another user's `/activityLogs/{logId}` record.
