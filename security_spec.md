# VoiceMunim Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Owner Isolation (Master Gate)**: All shop data lives under `/shops/{shopId}` where `shopId == request.auth.uid` and `request.auth.token.email_verified == true`.
2. **Parent Existence & Relational Sync**: Subcollection writes verify `exists(/databases/$(database)/documents/shops/$(shopId))` and `incoming().shopId == shopId`.
3. **Immutability & Append-Only Ledgers**:
   - `inventory_ledger` documents cannot be deleted; updates can only flip `syncedToSheet` (`false -> true`) on existing rows.
   - `cashflow_ledger`, `receipt_logs`, `ivr_logs`, and `abuse_audit_logs` are strictly append-only (no `update` or `delete`).
   - `pending_confirmations` enforce status locking: once `status` leaves `'pending'` (`'confirmed'`, `'cancelled'`, `'expired'`), it is terminal and immutable.
4. **Server Temporal Integrity**: All `createdAt` / `updatedAt` fields must equal `request.time`.

## 2. Adversarial "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Tenant Read/Write**: Signed-in user `attacker_uid` attempts `get(/shops/victim_uid)` -> Denied by `isShopOwner(shopId)`.
2. **Unverified Email Write**: Token has `email_verified: false` -> Denied by `isVerifiedUser()`.
3. **Ghost / Shadow Field Injection**: Creating `/shops/{uid}` with extra field `isAdmin: true` -> Denied by `data.keys().hasOnly(...)`.
4. **Owner Spoof on Create**: Creating `/shops/{uid}` with `ownerUid: "someone_else"` -> Denied by `data.ownerUid == request.auth.uid`.
5. **Client Timestamp Forgery**: Creating ledger row with `createdAt: "2020-01-01"` -> Denied by `data.createdAt == request.time`.
6. **ID Poisoning**: Creating `/shops/{uid}/skus/${'a'.repeat(500)}` or invalid chars `sku$1` -> Denied by `isValidId(skuId)`.
7. **Ledger Tampering (Modify Delta)**: Attempting to update `deltaQty` or `amountInr` on `inventory_ledger` -> Denied (only `syncedToSheet: true` transition allowed).
8. **Ledger Deletion**: Attempting `delete` on `inventory_ledger` or `cashflow_ledger` -> Denied (`allow delete: if false`).
9. **Terminal Confirmation Replay**: Attempting to update `pending_confirmations` when `existing().status == 'confirmed'` -> Denied by terminal state gate.
10. **PII Leak via List Query**: Unfiltered list on `/shops` or cross-user list on subcollections without `shopId == request.auth.uid` -> Denied (`shops` disallows `list`, subcollections check `resource.data.shopId == request.auth.uid`).
11. **Unbounded Alias Array**: Writing 50 aliases into `Sku.aliases` -> Denied by `data.aliases.size() <= 10`.
12. **Type Poisoning on Update**: Updating `Shop.activeRole` to `'superadmin'` or `StockBalance.baseQty` to a string -> Denied by `isValidShop` / `isValidStockBalance` wrapping `allow update`.
