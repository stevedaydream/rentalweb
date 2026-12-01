# Codex 開發路線與驗收
## 工作方式
在最新 main 建立 feature/smart-tag-property-management，先讀 AGENTS/README 及同目錄 smarttag-design.md、smarttag-references.md、smarttag-database.md。確認現有功能、架構、測試命令、資料來源及授權，寫入實作決策與進度。維持繁體中文、行動優先及既有 UI。禁止直接部署 production 或合併 main。文件為需求提案，必要架構調整需記錄理由。
## P0 — Gateway 與房間指南
- [x] 查核現有 auth、router、rules、functions、Data Connect、feature flags。
- [x] 房間及設備的標籤發行、待驗證、啟用、token 解析、QR 備援、登入回跳、停用、遺失與換標。
- [x] 房間數位門牌依身分投影，整合租約、剩餘天數、帳單、聯絡、Wi-Fi、報修、點交與可發布的生活資訊。垃圾清運由房東填寫並核對來源與日期。
- [x] SmartTag 安全規則、demo 模擬器權限測試及退租撤權。
驗收：模擬器已驗證複製標籤不能越權、停用即失效、訪客投影與回應禁止快取。實體 NFC／QR 掃描仍待 Android、iOS 驗收。
## P1 — 資產及 2D 配置
- [x] 房間設備建檔、編輯、NFC 綁定、履歷、保固、單張照片、調度、報廢與既有報修串接。
- [x] 點交清冊與資產映射，保存歷史快照。
- [x] 2D 編輯器：拖曳、旋轉、縮放、網格、復原、儲存/載入、房客唯讀。
驗收：點選設備顯示正確 assetId，掃描帶入報修，轉移設備不破壞舊點交紀錄。
## P2 — 庫存及維修保養
- [x] 品項及儲位標籤、領用、補貨、退回、盤點、交易紀錄、安全庫存提醒。
- [x] 原子交易、冪等及負庫存防護；保養排程、維修成本歸戶。
驗收：同時兩人領用不能超扣，重送不重複扣庫存/計費，報修成本可追溯。
## P3 — NFC Studio
- [x] API 契約、Auth、批量發行、寫入驗證、撤銷、操作文件。
- [ ] 實機 Android/iOS URL 測試及 QR 備援；另一 repo 實作需獨立工作。
## P4 — 可選進階
3D、點交平面圖附件、預防維護分析、IoT、SaaS 方案；先完成 MVP 再決定。
## Definition of Done
每階段有測試、權限驗收、build/typecheck/lint（以 repo scripts 為準）、遷移說明、文件、變更摘要及未完成事項。記錄實際執行結果，不宣稱未跑的測試通過。提供可審查 branch/PR，等待使用者決定是否合併。先交付 P0 最小可用版本，再逐階段擴充。


## 2026-12-01 實作進度

- 功能分支為 `feature/smart-tag-property-management`。[14 個開源參考專案的固定版本、授權與採用決策](smarttag-research.md) 已記錄。
- Vue Router 增加 `/t/:token` 和房東管理頁。Pinia 與 Firebase Auth 沿用現有登入，掃碼回跳只接受同站固定格式的路徑。QR 使用現有本地產生器。
- Firestore 的 `properties`、`rooms`、`tenants`、`contracts` 及 `repair_requests` 各自維持現有資料權責。主程式及儲存庫未找到使用中的 Data Connect schema，SmartTag 以 Firestore 作為唯一來源。建物須屬於目前房東，且房間須已指派建物。舊租客資料沒有精確 `roomId` 時，先由房東核對關聯再啟用。
- 訪客只取得明確發布的生活欄位。承租人須有一致的帳號、房東、房間及有效租期，才能取得私有指南。既有合約、繳費、聯絡與點交頁面仍從原有服務讀取。垃圾清運以地方政府資料為準，本次提供手動發布及來源記錄，官方資料自動同步仍待實作。
- 設備綁定至房間。報修從掃描頁帶入設備資料，由 Cloud Functions 重新檢查權限並寫入既有工單。調度或報廢會撤銷設備標籤，保留資產歷程。P1 點交映射與 2D 編輯器仍待實作。P2 庫存及保養、P3 NFC Studio 與 P4 仍待實作。電表與公共區域亦尚未支援。
- NFC 寫入驗證目前由房東貼回裝置讀到的 HTTPS 網址，伺服器核對 token 後啟用。這個流程需要實機讀回驗收，系統本身無法證明網址確實來自晶片。

### 啟用、回滾與資料

1. 開發時只啟動獨立 `demo-smarttag-review`。PowerShell 可執行 `$env:NODE_OPTIONS='--dns-result-order=ipv4first'` 後，以 `firebase emulators:exec --only auth,firestore,functions --project demo-smarttag-review --config firebase.smarttag-test.json "node --test functions/smarttag.emulator.test.cjs"` 驗證。前端可用 `VITE_EMULATOR_PROJECT_ID=demo-smarttag-review` 指向同一個 demo 專案。
2. `system_config/smarttag` 缺少或 `enabled` 非 true 時，API 與房東功能預設關閉。日後試點可由管理端設定 `enabled: true` 並填入 `landlordIds` 白名單。現有維修旗標採預設開放，SmartTag 使用同一設定集合中的獨立文件以維持預設關閉。
3. 資料是新增集合與索引，試點前無需回填或搬移既有資料。停用旗標即可關閉入口與後端操作，已存標籤、設備與歷程可保留。這次未部署或觸碰正式資料。
4. 解析器目前限制每個 Functions 執行個體來源 IP 每分鐘 60 次，並限制執行個體數量。跨執行個體的全域節流、App Check、正式監控及日誌留存設定尚待試點前驗證。匿名掃描須可直接從一般手機瀏覽器開啟。

### 驗證記錄

- 獨立 demo 的 6 項 HTTP callable 與 Firestore 安全規則測試已通過，涵蓋預設關閉、房東隔離、同房東不同房、退租、訪客投影、待啟用及撤銷、雜湊存放、原始文件讀寫阻擋、直接工單偽造、並行重送、調度、報廢、合約狀態及短時間高頻解析。模擬器執行主機的 Node.js 24，Functions 仍宣告 Node.js 22。
- `npm run build` 通過，包含 739 項 Vitest、62 項 Node 測試、Vue 型別檢查及 PWA 建置。
- 既有管理員／安全規則 24 項、出帳 7 項及續約 8 項 emulator 測試通過。
- 本機 Chromium 以 390px、1440px 各跑深淺色。四組均完成房源入口、指南發布、NFC 網址驗證與 QR 產生、匿名檢視、登入回跳、租客 Wi-Fi、設備掃描報修、退租停權及標籤停用。頁面無水平溢出。手機 NFC 及相機 QR 掃描仍待實機測試。
- 新增前端檔案的 ESLint 檢查通過。全專案 `npm run lint` 仍受既有檔案的瀏覽器全域變數與格式錯誤影響。


## 2026-12-01 第二批實作進度

- P0 支援電表與公共區域標的，以及臺北市官方清運點位查詢。房東選點後才會填入公開指南草稿並保存核對日期。清運日、臨時停收及分類以主管機關公告為準。其他縣市沿用人工核對與填寫。[臺北市環保局清運點位資料](https://data.taipei/dataset/detail?id=6bb3304b-4f46-4bb0-8cd1-60c66dcd1cae)
- P1 完成房間配置版本、設備圖元綁定、網格、拖曳、旋轉、縮放、復原及租客唯讀。點交草稿可映射現有清冊並附配置；保留簽署時的設備與配置快照，原簽署原件不會跟著設備調度變更。PDF 可列印快照圖元；配置的參考底圖不列入點交快照，避免在歷史附件儲存非必要影像。
- P2 儲位與耗材標籤已接上 Gateway。庫存交易保存數量、單價快照、關聯設備及工單。結存及歷程同交易寫入，沖回另外新增紀錄。保養可排程、設定週期、記錄廠商及零件／人工，並將支出連到既有帳務。低庫存、缺貨、到期及近期費用在房東頁呈現，未發送獨立推播。
- P3 已在 RentalWeb 提供短效 NFC Studio API，並在獨立 SDD-NFC-Studio 分支加入 Android 批量發行、NDEF 寫入驗證及撤銷。[API、設定與手機驗收步驟](smarttag-studio.md)。
- P4 可選功能已完成配置立體預覽、點交 PDF 附件、保養摘要、電表裝置最新讀值、方案授權。立體預覽由 2D 圖元生成，沒有獨立 3D 模型編輯。電表最新讀值與正式抄表帳務分開。付費方案、支付服務及真實硬體校驗尚無營運驗收。
- Cloud Functions 新增可選共享節流與 Web App Check。功能仍預設關閉，試點須設定平台憑據及監控。本次只使用 demo，未部署。


### 第二批驗證

- 本機 Chromium 在 390px、1440px 的深淺色皆通過。覆蓋配置拖曳、旋轉、立體切換、儲存、租客唯讀、庫存登錄、Studio 連線碼及既有門牌與報修流程。另在 390px 深色從點交草稿關聯設備、附上配置並核對 Firestore 快照。
- 完整建置包含 740 項 Vitest、63 項 Node 測試、型別檢查與 PWA 建置。NFC Studio 分支 `feature/rentalweb-smarttag` 的提交 `8abc189` 已完成預設及測試專案設定的 URL 單元測試，並產生 Debug APK。
- 本機已實際查詢臺北市官方資料，士林區天壽里範例回傳 7 筆點位。CSV 去重、無效時間與格式變更另由 Node 測試涵蓋。
- SmartTag 模擬器 11 項通過，涵蓋租客唯讀、歷史快照、並行庫存、報修費用去重、短效連線撤銷、裝置讀值、App Check 門檻及共享節流計數。既有管理員、出帳與續約模擬器回歸分別 24、7、8 項通過。全專案 lint 存在既有規則錯誤，新增 SmartTag 介面及服務檔案另行檢查。
- Android 的實體標籤寫入及系統 URL 跳轉、iPhone NFC 與相機 QR、電表實機校驗、正式 App Check 證明及支付服務仍待外部環境驗收。
