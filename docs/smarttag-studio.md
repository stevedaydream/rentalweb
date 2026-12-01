# SmartTag 裝置整合

## NFC Studio

由 RentalWeb 房東在「數位門牌與設備 → 庫存、保養與批量標籤」產生 15 分鐘連線碼，再貼入 Android NFC Studio 的 RentalWeb 分頁。連線碼授權列舉自己的物業及標的、發行、驗證和撤銷標籤。它不授權指南、租客資料、庫存、帳務、保養或裝置金鑰。重發會立即停用前一個碼。房東也可以手動撤銷，停權時伺服器會拒絕使用。Android 不保存連線碼。

服務是 Firebase `smartTag` callable。透過 Firebase SDK 呼叫的登入使用者帶 Firebase Auth，原生 NFC Studio 使用 `POST` JSON，外層為 `{"data":{...}}`，其中包含 `studioSession`。成功回應為 `{"result":{...}}`。URL 使用同一個 RentalWeb 專案的 `asia-east1` HTTPS 函式網址。每個標籤只寫一筆 NDEF URI。Android 測試版可用 Gradle 參數 `-PrentalWebProject=測試專案ID` 指向已啟用功能的獨立 HTTPS 測試專案。

| action | data | result |
|---|---|---|
| `startStudio` | Web Firebase Auth | `studioSession, expiresAt` |
| `stopStudio` | Web Firebase Auth | `ok` |
| `studioTargets` | 省略 `propertyId` 時列物業。提供物業時使用 `propertyId, targetType?, after?`。 | `properties[]` 或 `targets[], next` |
| `issueBatch` | `targets: [{targetType, targetId}]`，每批 1–20 個不同標的 | `tags: [{targetType, targetId, token, url}]` |
| `issue` | `targetType, targetId` | `token, url` |
| `activate` | `targetType, targetId, token`，由讀回網址取得 token | `ok` |
| `revoke` | `targetType, targetId, reason?`，遺失用 `lost` | `ok` |

種類為 `room`、`asset`、`location`、`stock`、`meter`、`common`。每次發行都以交易重新驗證歸屬。混入跨房東標的會整批拒絕。換發立即撤銷原標籤。新網址只在發行時回傳，寫入失敗時保持待驗證。Android 寫入後會比對讀回的 NDEF 位元組，確認一致才請求啟用。啟用網路失敗時可重試啟用。再次掃描標籤或使用複製的 QR 仍由 RentalWeb 重新核對身分及租期。

## 實機驗收

1. 在正式資料以外的測試環境啟用一位測試房東，準備可寫、唯讀、容量不足各一張測試標籤。
2. 在 Android NFC Studio 用短效碼選取房間與設備，批量發行。逐張寫入並移開，核對後台狀態及 QR 是否指向同一網址。唯讀、容量不足及移開過早的標籤應保持待驗證。
3. 用 Android 與 iPhone 掃描已啟用的一筆 HTTPS NDEF URI，另用系統相機掃 QR。核對公開與登入後內容、不同房租客、設備報修、退租、停用及換標。系統是否顯示讀取通知依手機與 NFC 設定而異。
4. 對每個裝置記錄型號、系統版本、標籤規格、網路、是否啟用及錯誤狀態。瀏覽器、單元測試或裝置模擬器結果分開記錄。

## 選用電表裝置介面

房東在電表標的發行 `deviceKey`。它綁定一個電表，重新發行或撤銷後原金鑰失效。裝置可使用同一 callable 的 `meterReading`，傳 `meterId, deviceKey, sequence, kwh`。序號是非負整數，同一金鑰期間累計 kWh 不可倒退。同一序號和讀值重送成功，內容不一致或舊序號會被拒絕。房東可讀最新讀值。此介面保留和既有抄表、帳務分開的裝置資料，供實機校驗後評估接入既有出帳流程。

## 試點設定

`system_config/smarttag` 預設關閉。啟用前可為 Web 設定 Firebase App Check 的 reCAPTCHA Enterprise，Vite 透過 `VITE_FIREBASE_APPCHECK_SITE_KEY` 初始化 Web SDK，並在該設定文件設 `requireAppCheck: true` 要求登入呼叫提供有效證明。匿名門牌、短效 NFC Studio 及設備憑據維持各自的驗證方式。可在伺服端私有 `smarttag_rate_config/default` 配置 `enabled, key, perMinute` 啟用跨執行個體節流。雜湊金鑰至少 32 字元，允許限額 5–300，與本機執行個體限額同時生效。全域計數只保存 HMAC 識別碼及短效時間欄位，TTL 需要部署索引設定。

可選方案資料由營運方在伺服端 `smarttag_plans/{landlordId}` 設 `tier`。 `doorplate` 開放門牌與基本設備功能， `operations` 含配置、庫存、保養與設備連線。未指定時是試點。方案屬功能授權，訂閱、定價與收款需要獨立產品規格及支付服務。
