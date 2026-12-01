# SmartTag 資料與安全規格
以下為邏輯模型，非已確認實體 schema。先檢查 Firestore 與 Data Connect 的資料所有權及既有 ID，選定每類資料唯一權威來源，避免雙寫不一致。
| 邏輯集合 | 欄位/用途 |
|---|---|
| nfc_tags | id, tokenHash (unique), landlordId, propertyId, targetType, targetId, status, createdAt, updatedAt, revokedAt |
| assets | id, landlordId, propertyId, roomId?, category, name, model, serial, photos, purchaseDate, cost, warrantyEnd, status, manual, timestamps |
| asset_maintenance | assetId, landlordId, repairId?, type, performedAt, nextDueAt, vendor, cost, notes |
| asset_transfers | assetId, fromLocation, toLocation, actorId, timestamp |
| stock_items | id, landlordId, propertyId, locationId, name, unit, quantity, minQuantity, unitCost, version |
| stock_movements | stockItemId, landlordId, delta, type, actorId, roomId?, assetId?, repairId?, idempotencyKey, timestamp, costSnapshot |
| room_guides | roomId/propertyId, publicContent, privateContentRef, revision, updatedAt |
| room_layouts | roomId, landlordId, dimensions, units, backgroundRef, shapes[], assetId mapping, version |
| tag_events | tagId, actorId?, action, result, timestamp; minimize retained personal data |
## Access matrix
Anonymous: only explicitly published sanitized public content via resolver; no direct access to raw tag docs or room/lease records. Current authorized tenant: own room guide, permitted Wi-Fi, own contract/bills, safe asset info, own repair operations. Former tenant: no current room access. Landlord: only own properties/assets/stock/tenant data with ownership checked server-side. Admin/support: existing scoped roles and audited least privilege. Contractors: future explicit time-limited scopes, not implicit landlord access.
## Security invariants
- Firebase Auth verified server-side; enforce tenant lease/room relationship at time of request, not client-supplied role or roomId. Revoke at move-out.
- Firestore rules default deny; Cloud Functions/Admin SDK bypass rules so explicitly check permissions in every handler. Data Connect authorization separately verified.
- Public/private documents or server projections separated: Firestore document rules cannot redact individual fields. No credentials/PII in tags, URLs, logs or public cache; private Wi-Fi delivery no-store; protect secrets at rest and restrict writes.
- Generate cryptographically random >=128-bit tokens, hash for lookup if feasible; do not expose token inventory publicly. Resolve active tokens only; revoked/unknown tokens return safe generic response. Rate limit, App Check where compatible, audit mutations without leaking tokens. No open redirect.
- All mutation inputs validated; server time and authenticated actor assigned server-side. Stock delta + ledger append atomic, idempotent per scoped request, reject negative balance. Cost events keyed uniquely to avoid duplicate finance entries. Never mutate immutable history; reverse transaction to correct.
- Asset and tag references must share ownership; verify target exists and is active. Transfer/archive disables or re-evaluates relevant access. Preserve signed inspection snapshots.
## Migration/testing
Additive schema and indexes; feature flags default off; dry-run/backfill with report, reversible rollout; no destructive production migration. Emulator tests for anonymous, landlord A/B, tenants A/B, same landlord different rooms, former tenant, disabled/copied token, direct API bypass, malformed inputs, concurrent stock writes, repeated idempotency keys, cache/redirect behavior. Verify existing regression tests.
