# Security Specification: Firestore Rules for Archive Integrity Monitor

This document details the security model, invariants, test cases, and validation strategies for Firestore persistence of crawl snapshots.

## 1. Data Invariants

- **Ownership Isolation**: Read, create, update, and delete access to a snapshot MUST only be permitted if the user is authenticated and is the validated owner of that snapshot (`resource.data.ownerId == request.auth.uid` or `request.resource.data.ownerId == request.auth.uid`).
- **Required Fields**: During snapshot creation, the payload MUST contain `id`, `name`, `timestamp`, and `ownerId`.
- **Identity Integrity**: The user cannot forge their owner ID during creation. It must strictly match `request.auth.uid`.
- **Field Immutability**: The fields `id`, `ownerId`, and `timestamp` cannot be changed after creation. All updates to updates must preserve these values.
- **Valid Types & Constraints**:
  - `id` and `name` must be strings.
  - `onlineCount`, `offlineCount`, `pageLimit`, `pagesScanned`, and `totalVideos` must be integers (numbers) if present.
  - `id` must be maximum 128 characters and match `^[a-zA-Z0-9_\-]+$`.
  - `name` must be maximum 256 characters.

---

## 2. The "Dirty Dozen" Payloads

We define 12 payloads designed to break the rules of Identity, Integrity, and State:

1. **The Identity Forgery**: User A attempts to create a snapshot with `ownerId` set to User B.
2. **The Anonymous Write**: Unauthenticated user attempts to create a snapshot.
3. **The Shadow Update**: Valid snapshot owner attempts to inject a hidden field (e.g., `ghostField: true`) during an update.
4. **The Owner Hijack**: Authenticated User B attempts to read User A's snapshot.
5. **The Cross-User Overwrite**: User B attempts to delete User A's snapshot.
6. **The Resource Poisoning**: User attempts to use a toxic 1MB non-alphanumeric string as the `id` field.
7. **The Type Poisoning**: User attempts to write boolean/array values into numeric indicator fields (`onlineCount = true`).
8. **The Timestamp Spoof**: User attempts to forge the snapshot `timestamp` during creation to match a year-old client date.
9. **The Immutable Field Change**: Owner attempts to change the `ownerId` field during a snapshot details update.
10. **The Key Size Exhaustion**: User attempts to save an extremely large name (greater than 10KB) to exhausting storage.
11. **The Partial Key Omission**: User attempts to create a snapshot with the mandatory field `name` completely omitted.
12. **The Terminal State Alteration**: User tries to update key fields inside a locked snapshot (if state is terminal).

---

## 3. Test Runner & Rules Draft

Our rules ensure all these payloads fail validation. Below we define the verification conditions and helper structures.
To test, we can use the Firestore Rules Emulator or deploy rule parameters. All "Dirty Dozen" operations result in `PERMISSION_DENIED`.
