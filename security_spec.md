# ElectroTherm Firestore Security Specification

## 1. Data Invariants & Relationship Mapping

- **Master Source of Truth:** `/users/{userId}` is the parent workspace owner document for each authenticated Google user (`userId == request.auth.uid`).
- **Subcollection Relationship:** `/users/{userId}/runs/{runId}` stores saved 2D thermal simulation runs. Access to any `ThermalRun` requires that the parent `/users/{userId}` document exists and its `uid` field matches `request.auth.uid` (Master Gate).
- **Zero PII Leakage:** No emails, phone numbers, or street addresses are stored in readable collections. `/users/{userId}` is strictly owner-only (`get`, `create`, `update`, `delete`) and `list` is explicitly denied.
- **Temporal Integrity:** `createdAt` must equal `request.time` on creation and remain immutable on updates. `updatedAt` must equal `request.time` on creation and updates.
- **Strict Keys & Bounds:** Every field in `UserProfile` and `ThermalRun` is strictly typed, bounded in length/range, and validated against an exact key allowlist (`hasAll` + `hasOnly`) on creation and action-scoped `affectedKeys().hasOnly(...)` on update.
- **Verified Identity:** All write operations require `request.auth != null && request.auth.token.email_verified == true`.
- **Path Hardening:** All single-document operations validate `userId` and `runId` with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `size() <= 128`).

## 2. The "Dirty Dozen" Adversarial Payloads

Every payload below MUST evaluate to `PERMISSION_DENIED`:

1. **Unauthenticated Read/Write (`auth == null`)**: Attempting to read or create `/users/userA/runs/run1` without authentication.
2. **Unverified Email Write (`email_verified == false`)**: Authenticated user with `email_verified: false` attempts to create a `ThermalRun`.
3. **Cross-User Identity Spoofing (Path vs Auth)**: `userB` attempts to read or create `/users/userA/runs/run1`.
4. **Cross-User Owner Field Spoofing**: `userA` creates `/users/userA/runs/run1` with `uid: "userB"`.
5. **Orphaned Subcollection Write (Missing Master Gate Parent)**: `userA` creates `/users/userA/runs/run1` when `/users/userA` does not exist.
6. **Shadow Field Injection ("Ghost Field")**: `userA` creates `/users/userA/runs/run1` containing all required fields plus `isAdmin: true`.
7. **Oversized String / Denial-of-Wallet Poisoning**: `userA` creates `/users/userA/runs/run1` with an 81+ character `title` (or `runId` containing invalid characters / >128 chars).
8. **Invalid Enum / Value Poisoning**: `userA` creates or updates a run with `preset: "reactor"` or `mesh: 999` or `power: 5000`.
9. **Client-Spoofed Timestamp**: `userA` creates a run where `createdAt` does not equal `request.time`.
10. **Immutable Field Tampering on Update**: `userA` updates `/users/userA/runs/run1` attempting to alter `createdAt` or `uid`.
11. **Disallowed Update Key Mutation**: `userA` updates `/users/userA/runs/run1` with a partial field subset containing an unknown key `role: "admin"`.
12. **User Directory Enumeration (`list` on `/users`) or Cross-Owner Run Listing**: Any user attempts `list` on `/users`, or attempts `list` on `/users/userA/runs` where `resource.data.uid != request.auth.uid`.
