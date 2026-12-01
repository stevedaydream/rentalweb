# SDD SmartTag — 智慧物業管理設計
狀態：提案，待 Codex 實作與驗證。目標：以 NFC/QR 將實體房間、設備、耗材連接 RentalWeb，不另建租屋系統。
## 現況與整合
先讀取 README、AGENTS、rental-system/src/router/index.ts、types/index.ts、firebase/config.ts、stores/auth.ts、firestore.rules、Cloud Functions、Data Connect schema 與 feature flags。既有 roomService、propertyService、buildingService、tenantService、leaseService、billService、repairService、inspectionService、propertyCostService、announcementService 為優先整合點。inventory.ts 是點交物品清冊及賠償規則，保留歷史快照，不直接覆寫成資產表。實際資料來源與權限以最新程式為準。
## NFC Gateway
新增 /t/:token，標籤只寫 HTTPS NDEF URL，QR 使用同一 URL。高熵隨機 token（至少 128-bit），後端解析綁定對象及狀態，支援房間、設備、耗材收納位置、電表、公共區域。標籤建立、待寫入、驗證啟用、停用、遺失、換標、稽核；換標撤銷舊 token。登入後安全返回入口，禁止任意外部 redirect。掃描不是認證，UID 也不是秘密。不可透過 GET 修改庫存。Android/iOS NDEF URL 跳轉，QR 備援；抗金屬、防水按貼附位置選擇。標籤寫入與實際手機相容性須測試。
## 房間數位門牌
手機優先，沿用既有 UI、繁體中文。房東可編輯房間資訊及看所屬房客資料；目前授權房客可看設備配置、Wi-Fi SSID/密碼（按授權顯示）、本人租約、剩餘租期、帳單及既有繳費入口、聯絡房東、報修、入住退租點交、租約規範。訪客只可看房東明確發布的公共生活資訊，不揭露房間是否有人住、私人電話、租客、租期、Wi-Fi 或帳單。生活指南包含交通、商店、醫療、垃圾清運時間、分類、來源及最後更新日期；以物業設定、官方資料為主，無資料時顯示未設定。退租撤權並提示更換 Wi-Fi 密碼。
## 設備資產管理
每件設備有 assetId、名稱、分類、位置、照片、品牌型號序號、購入日、成本、保固、狀態、操作說明及 NFC。房東建檔→配置→點交→巡檢/保養→報修→調度→報廢；保留歷程與點交快照。掃描設備直接帶入報修表，連動 repairService，不重建既有工單。保養週期與逾期提示，記錄廠商、零件、人工與費用。房客只看安全使用資訊與報修，不看成本。調度需檢查同一房東下的物業權限。
## 視覺配置
先做 2D：Vue-Konva 或符合授權的替代方案。平面底圖、牆門、房間尺寸、家具/設備圖示、拖曳、旋轉、縮放、網格吸附、復原、儲存版本；每個設備圖元連 assetId，點選顯示資料卡。房客唯讀。避免將完整敏感配置公開；後續再評估 Three.js 3D、點交附件匯出。
## 耗材管理
以品項及收納盒/貨架為標籤單位。品項、單位、庫存位置、安全庫存、補貨、領用、退回、盤點調整、歷史紀錄；支援批號/效期作為後續選項。領用可連房間、設備、工單、成本。交易原子性、冪等鍵、不可負庫存、不可直接覆寫歷史，錯誤以反向交易更正。低庫存/缺貨提醒；財務串接避免重複入帳。
## NFC Studio 整合
參考 stevedaydream/SDD-NFC-Studio。先定義 RentalWeb 認證 API：列舉授權物業/標的、發行標籤 URL、確認寫入驗證、停用與批量發行。Android 端用正式 Firebase Auth 流程或短期授權，不嵌入管理金鑰。寫入後 read-back 檢查，不將 UID 當認證。不在本次文件提交修改另一 repo。
## 產品方向
暫定名稱 SDD SmartTag，通用於租屋、旅宿、物業、倉儲。SaaS 功能級別及標籤套件為未驗證商業構想，不先實作收費。所有新功能經 feature flag 漸進開放。
