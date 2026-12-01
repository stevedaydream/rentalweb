# Codex 開發路線與驗收
## 工作方式
在最新 main 建立 feature/smart-tag-property-management，先讀 AGENTS/README 及同目錄 smarttag-design.md、smarttag-references.md、smarttag-database.md。確認現有功能、架構、測試命令、資料來源及授權，寫入實作決策與進度。維持繁體中文、行動優先及既有 UI。禁止直接部署 production 或合併 main。文件為需求提案，必要架構調整需記錄理由。
## P0 — Gateway 與房間指南
- [ ] 查核現有 auth、router、rules、functions、Data Connect、feature flags。
- [ ] 標籤 CRUD、token resolver、QR 備援、登入後安全返回、停用/換標。
- [ ] 房間數位門牌：房東/房客/訪客資料投影；租約、剩餘天數、帳單、聯絡、Wi-Fi、報修、生活資訊與垃圾車資料。
- [ ] 安全規則與 emulator tests；退租撤權。
驗收：手機掃描示範標籤能到正確入口；複製標籤不能越權；停用即失效；匿名不洩露私人資訊；既有租屋流程正常。
## P1 — 資產及 2D 配置
- [ ] 設備 CRUD、NFC 綁定、履歷、保固、照片、調度/報廢、報修連動。
- [ ] 點交清冊與資產映射，保存歷史快照。
- [ ] 2D 編輯器：拖曳、旋轉、縮放、網格、復原、儲存/載入、房客唯讀。
驗收：點選設備顯示正確 assetId，掃描帶入報修，轉移設備不破壞舊點交紀錄。
## P2 — 庫存及維修保養
- [ ] 品項及儲位標籤、領用、補貨、退回、盤點、交易紀錄、安全庫存提醒。
- [ ] 原子交易、冪等及負庫存防護；保養排程、維修成本歸戶。
驗收：同時兩人領用不能超扣，重送不重複扣庫存/計費，報修成本可追溯。
## P3 — NFC Studio
- [ ] API 契約、Auth、批量發行、寫入驗證、撤銷、操作文件。
- [ ] 實機 Android/iOS URL 測試及 QR 備援；另一 repo 實作需獨立工作。
## P4 — 可選進階
3D、點交平面圖附件、預防維護分析、IoT、SaaS 方案；先完成 MVP 再決定。
## Definition of Done
每階段有測試、權限驗收、build/typecheck/lint（以 repo scripts 為準）、遷移說明、文件、變更摘要及未完成事項。記錄實際執行結果，不宣稱未跑的測試通過。提供可審查 branch/PR，等待使用者決定是否合併。先交付 P0 最小可用版本，再逐階段擴充。
