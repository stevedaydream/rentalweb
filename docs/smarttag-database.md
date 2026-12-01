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


## 目前實體資料

| Firestore 集合 | 用途 |
|---|---|
| `smarttag_tags`、`smarttag_bindings` | 標籤以 192-bit 隨機 token 的 SHA-256 為文件 ID。每項標的有一筆目前綁定，發行、換標和撤銷均在交易內處理。 |
| `smarttag_public_guides`、`smarttag_private_guides` | 公開欄位及 Wi-Fi 分開存放。指南使用版本檢查。Wi-Fi 只經授權、禁止快取的伺服端回應傳回，沿用 Firestore 服務端靜態加密，密碼欄位不建立索引。 |
| `smarttag_assets/{assetId}/history` | 設備歸屬房間、建物及房東，異動保留前後欄位及位置。業務報廢保留資產與履歷。照片限一張小圖，只供房東管理，照片欄位不索引。 |
| `smarttag_repair_receipts` | 按租客與請求識別碼去重，工單仍存於 `repair_requests`。 |
| `smarttag_events` | 房東與租客的 SmartTag 異動稽核。記錄行為、標的、時間與租戶邊界。 |

SmartTag 原始集合沿用 Firestore 預設拒絕規則。公開及租客內容為 callable 白名單投影，輸入僅作為文字顯示。房東確認發布時需檢查公開欄位內容。保養、庫存、配置圖與點交映射仍為後續模型。


## 第二批實體資料及交易

| 路徑 | 邊界 |
|---|---|
| `smarttag_layouts/{roomId}/versions` | 部署時新增配置模型、不可覆寫的版本歷程及樂觀版本檢查。租客權限每次讀取重算。 |
| `inspections.smartTagSnapshot` | 僅房東的草稿 callable 可建立快照。簽署後只允許既有照片清理時間戳欄位更新。舊資料缺少欄位時繼續沿用原流程。 |
| `smarttag_locations`、`smarttag_stock`、`smarttag_stock_movements`、`smarttag_stock_reversals` | 儲位與品項屬於房間及建物。由交易保存整數結存與不可覆寫的異動。每筆原交易只能被沖回一次。 |
| `smarttag_maintenance`、`smarttag_maintenance_repairs`、`bills.smartTagMaintenanceId` | 保養與帳務支出在同一交易，關聯報修而有既有支出時比對金額及歸屬後沿用。獨立報修歸戶憑據可防止支出刪除後重複入帳。 |
| `smarttag_auxiliary`、`smarttag_meter_keys`、`smarttag_meter_latest` | 電表與公共區域標的；電表金鑰只存雜湊，讀值只保存最新樣本，不直接出帳。 |
| `smarttag_studio_sessions`、`smarttag_studio_active` | 15 分鐘雜湊憑據與房東目前生效連線。過期、替換或撤銷立即由 API 拒絕。TTL 清理過期資料。 |
| `smarttag_rate_config`、`smarttag_rate_limits`、`smarttag_plans` | 伺服端共享節流與試點方案，在缺少配置時保留現有預設。無需回填。 |

回滾時先停用 SmartTag 旗標，再關閉裝置連線。簽署點交與現有帳務資料保留。共享計數和 Studio 過期憑據由 TTL 回收。
