# 專案總覽

## 專案概述

**租屋管理系統（rental-system）** — 多角色租屋管理 Web 應用（PWA），提供房東、租客、超級管理員三種使用情境。  
部署於 Firebase Hosting，後端運行於 Firebase Cloud Functions（asia-east1）。  
Firebase 專案 ID：`rental-system-7675e`

---

## 技術架構

### 2026-12-01 SmartTag 數位門牌與設備

- 新增預設關閉的 SmartTag 試點。房東可發行、驗證、停用或換發房間與設備的 NFC 網址及 QR 碼。門牌依訪客、目前承租人與房東顯示不同欄位。
- 資產建檔、保固、照片、調度、報廢及履歷沿用 Firestore。掃描報修會建立現有工單，設備調度或報廢會撤銷原標籤。
- 實作、資料模型、測試及實機驗收進度見 [SmartTag 開發路線](../docs/smarttag-roadmap.md)。

### 2026-12-01 SmartTag 點交、庫存與 NFC Studio

- 完成配置編輯及房客唯讀、點交設備快照與 PDF 附件、庫存異動、保養排程及費用歸戶。SmartTag 資料仍沿用現有房源、租約、點交、報修及帳務關聯。
- 新增短效 NFC Studio API、批量標籤、電表與公共區域標的，以及臺北市官方清運點位查詢。Android 整合位於獨立分支。完整驗證及試點設定見 [SmartTag 開發路線](../docs/smarttag-roadmap.md) 和 [裝置整合契約](../docs/smarttag-studio.md)。

### 2026-11-16 帳務頁頂部按鈕整理

- 手機：月份與「更多」一列，「一鍵生成帳單」「記一筆」等寬一列；桌機維持一列，「更多」移到最後。生成紀錄按鈕收進「更多」選單（本月生成紀錄（N）），生成按鈕上的次數徽章保留。月份選單手機改靠左展開，避免超出畫面。
- 驗證：型別檢查通過；本機 375px 與 1280px 檢查排列與月份選單位置（未部署）。

### 2026-11-15 支出不用收款狀態、收款與預收明細可查

- 支出：「記一筆」切到支出時不顯示狀態，存檔一律 `completed`；帳務平鋪清單的支出一律顯示「已付」、不出現收款按鈕，自動逾期也只處理收入。既有存成待收款／逾期的支出資料未改，僅顯示層視為已付（支出統計本來就不看狀態）。
- 收款明細：帳單的 `payments` 逐筆顯示於「收款與修改紀錄」視窗（`BillHistoryModal` 新增 `payments` prop，區分「收款／預收沖抵」並合計）。依租客檢視的收入列有收款紀錄時顯示「明細」按鈕（含預收沖抵時標「明細・含預收」）；平鋪清單已結清列加「含預收沖抵」標籤。
- 預收明細：租客抽屜「帳單紀錄」分頁新增可展開的「預收餘額明細」，列出 `creditLog` 存入／扣除（新到舊）。
- 支出對象預填：「記一筆」選台電帳單／台水帳單／房屋稅／地價稅／火災險時，對象自動填入台灣電力公司／台灣自來水公司／稅務局／保險公司（只取代空白或其他類別的預填值），對象改為選填；留空且未選建物時存成預填值（2026-11-15 已部署 Hosting）。
- 驗證：型別檢查、736 項前端測試通過；以本機 demo 模擬器虛構資料檢查桌面帳務頁兩種檢視、收款明細視窗、記一筆支出，及 375px 租客抽屜。2026-11-15 已部署 Hosting。

### 2026-11-13 調租續約當期租金拆段合併

- 問題：調租續約（如 5,500→6,000，舊約到 10-23、新約 10-24 起）落在計費期間中間時，同期只能開一張租金單，舊價段或新價段其中一段永遠漏收（續約生效前出帳漏新價 19 日、生效後出帳漏舊價 12 日）。
- 修正：`continuity.mjs` 新增 `rentChangeRenewal`，辨識月繳無縫調租續約（生效前看 `pendingRenewal`，生效後看 `previousEndDate`＋`previousRent`）；`planner.mjs` 該期按日拆段，舊租金算到換約前一日、新租金自換約日起，合併成一張，說明寫明兩段單價，`prorated.rentChange` 記錄換約日與前後租金。`promoteRenewal` 接續時寫入 `previousRent`；管理員編輯合約時一併清除。
- 限制：本次前已接續的調租續約沒有 `previousRent`，出帳只收新租金段並警告前段需人工補開。
- 驗證：736 項前端、62 項 Node、15 項出帳／續約模擬器測試通過；2026-11-13 已部署 Cloud Functions。

### 2026-11-12 續約租客電費歸屬

- 問題：續約接續後租客 `leaseStart` 被改成新約起日，抄表期間若跨越續約日（如 502：抄表 10-10～11-12、新約 10-24 起），電費被判為「跨租客／空房期間」而不出帳。租金已用 `effectiveRentLease` 接續，電費歸屬卻只看當期租期。
- 修正：`functions/billing/continuity.mjs` 新增 `occupancyLease`，電費 `occupant()` 改用「持續入住期間」——起日取合約 `occupancyStart`／`rentContinuityStart`，迄日延伸至已排定且無縫接續的 `pendingRenewal`；與是否漲租無關。帳單上的租期欄位仍記原租約。`promoteRenewal` 接續時寫入 `occupancyStart`；管理員編輯合約時與 `rentContinuityStart` 一併清除。
- 限制：本次之前「漲租續約」已接續的合約沒有 `occupancyStart`，跨續約日的抄表仍需人工處理。
- 驗證：736 項前端、61 項 Node（含新增 2 項續約電費測試）、15 項出帳／續約模擬器測試通過；2026-11-12 已部署 Cloud Functions。

### 2026-10-11 帳單列印電費說明

- 繳費通知單在組裝列印內容時，將已儲存電費明細中的「保底」改為「基準值」，單月明細顯示「以每度 5 元計費」（依實際設定單價）；涵蓋合併列印、分別存檔及舊帳單重印，不變更計費規則、金額或原始紀錄。
- 驗證：完整 `npm run build`（736 項前端／共用規則測試、59 項 Node 測試、型別檢查及 PWA 建置）通過。以本機虛構帳單呼叫實際列印組裝函式並啟動預覽，檢查 390px／1440px 深淺色；列印範本維持固定 A4 淺色版面。未連線正式資料或呼叫伺服端 PDF 服務。

### 2026-10-10 管理員平台營運改造

- 管理員首頁以資料異常、房東求助與快速搜尋為主，統計為輔。提供全平台清單與房東詳情雙入口，管理房東、建物、房間、租客、帳單、租約及簽署合約；原房東／租客流程沿用。
- `functions/admin/` 集中權限、欄位白名單、版本檢查、交易、稽核與重試憑據。一般資料編輯可選填原因；收付款、預收調整、租約、簽署、服務狀態、刪除及維護設定必填原因。簽名與凍結範本以雜湊記錄異動，原件留在合約文件，避免稽核重複影像超過單份文件上限。
- 收款共用既有分配規則，支援部分付款、溢繳轉預收、逐筆撤銷及退回預收沖抵；作廢保留原帳單，重開使用新的穩定識別碼。租約新增／異動同步租客與房源；支援排程續約、取消及退租結算。簽署合約可建立、查閱、列印、重發連結、退回重簽、房東核對、作廢重建，保留被取代原件。
- 租客登入帳號可建立、配對未配對帳號、重設密碼、停用／恢復及發放一次性啟用連結。Auth 與 Firestore 透過持久工作與租客鎖協調，未完成操作可重試；不在稽核保存密碼。
- 房東停用分為「只停房東」與「整戶暫停」：前者保留租客及自動作業；後者限制租務存取、出帳與租務主動通知，Bot 回覆暫停。封存另從預設房東清單隱藏。房東仍可使用平台求助；恢復後逐月預覽並選擇補帳，舊通知不重送，可選擇通知本次補單。
- 整戶永久刪除先預覽範圍、輸入確認文字及原因，分批移除文件與已關聯附件；保留租客登入帳號並解除房東關聯。刪除清單分頁保存，中斷後可從平台維護接續，稽核保留統計。
- 平台求助提供截圖、往返留言、未讀提醒及四種案件狀態；站內通知保留。獨立平台 LINE Bot 僅負責通知、綁定及導回網站，房東與管理員各自綁定；租客重要異動通知沿用其房東 Bot。發送失敗保留狀態，重試沿用 LINE retry key，已接受的重複請求視為成功。
- 維護區保留功能開關與平台 Bot 設定；正式版不開放測試資料／模擬器路由，後端測試清除亦限制模擬器。`firebase.admin-test.json` 為獨立 Auth／Firestore／Storage 測試設定；本機開發可透過 `VITE_EMULATOR_PROJECT_ID` 使用虛構 demo 專案。
- 本次在 `feature/admin-operations` 實作，2026-10-10 已合併至 `main`；尚未部署。上線須同步部署 Hosting、Cloud Functions、Firestore Rules 與 Storage Rules，並於平台維護填入獨立客服 Bot 設定。正式憑證與私密設定見 `secret.md`；LINE 實機發送與正式頻道尚未驗證。
- 驗證：736 項前端／共用規則測試、59 項 Node 測試、24 項管理員與權限整合測試、15 項出帳／續約回歸測試，共 834 項通過；型別檢查、正式 PWA 建置及後端語法檢查成功。以本機虛構資料實際檢查 390px／1440px 深淺色畫面，完成基本資料修改、部分收款、房東開案、平台回覆、站內提醒及整戶停用／恢復；未使用正式資料或發送正式 LINE 訊息。
- 資料量限制：一般管理掃描每集合最多 20,000 份文件，清單分頁 100 筆；超出範圍明確拒絕，避免靜默遺漏。帳號建立／配對同交易同步最多 300 份既有租約與帳單；整戶刪除工作最多保存 80,000 個文件／檔案／帳號項目；單筆超大租約出帳需先整理抄表資料。

### 2026-10-10 歷史遷移範本白話填寫說明

- 歷史範本升至 v4，欄名、頁面及驗證提示以「舊租客編號／舊帳單編號／舊付款編號」取代「鍵」。填寫說明依三張表逐欄標示必填與選填，解釋自行編號、不重複與跨表重用的差別，提供一張帳單分兩次付款的完整例子；補充日期、金額、空表及匯入步驟，調整範本欄寬方便閱讀。資料欄位順序及匯入規則不變，舊範本仍可使用。
- 驗證：6 項歷史遷移測試、型別檢查及正式建置通過；實際檢查 390px／1440px 畫面並下載範本，以說明中的例子及舊版欄名分別預覽，均為 1 位租客、1 張已結清帳單與 2 筆付款，無瀏覽器執行錯誤。未執行確認匯入。

### 2026-10-10 資料匯入中心移至設定分頁

- 「資料匯入中心」改為與「帳戶」同級的設定分頁，移除原本常駐的入口卡片；選取時才載入匯入頁，網址以 `tab=import` 保留選取狀態。原獨立匯入網址與歷史資料遷移入口維持可用。
- 驗證：型別檢查與正式建置通過；使用本機模擬器檢查 390px／1440px 實際畫面、分頁切換、重新整理與獨立網址，無水平溢出或瀏覽器執行錯誤。未執行資料匯入。

### 2026-10-09 全站頁面風格統一

- 暖白、墨黑與霧金擴展至房東、租客、管理員、登入／註冊、找房、操作說明與獨立流程；共用中文字體、卡片、表單、焦點提示與深淺色變數。`body.app-theme` 涵蓋 Teleport 彈窗，成功／警告／錯誤保留原有語意色，減少動態效果偏好時停用裝飾動畫。
- 三種角色的主要頁首共用 `ServicePageHeading`，支援動態標題與描述插槽；`ServiceBrand` 統一登入、帳號啟用、入住準備與簽署入口。管理員導覽與找房主視覺改為墨黑、霧金；流程頁保留原有步驟結構，初次設定支援同一組深色變數。手機工具列可換行，找房頂列於窄螢幕縮短註冊文字，表單使用 16px 字級。
- 驗證：787 項測試、型別檢查與正式建置通過；以本機 Firebase 模擬器及虛構資料檢查 46 條路由的 390px／1440px 畫面，無空白頁、執行錯誤或水平溢出；另檢查 32 組 360px 深淺色畫面，涵蓋維護頁、初次設定及報修彈窗。共用頁首深色描述為 `rgb(182, 172, 157)`，Teleport 表單字級為 16px。未執行正式資料寫入、簽署或 LINE 發送。
- 本次在 `feature/unified-page-style` 完成，尚未合併或部署；上線只需更新 Hosting，後端與資料規則不需變更。

### 2026-10-08 LINE Bot 與服務入口改造

- 2026-10-09 網頁入口統一加入 LINE 官方 `openExternalBrowser=1`：卡片按鈕、Quick Reply、新建圖文選單及簽署通知中的系統連結交由外部瀏覽器開啟，保留原頁籤、簽署碼與錨點；既有參數覆寫為 1，不重複加入。787 項測試、型別檢查及建置通過，相關 12 個後端函式已部署。既有圖文選單須重新產生，舊訊息連結不會追溯更新；手機 LINE 開啟行為尚未實機檢查。
- 房東／租客的查詢回覆與系統推播統一為暖白、墨黑、霧金 Flex 卡片；帳單突出剩餘應繳金額，保留部分付款與逾期資訊。Quick Reply 固定主選單，搭配目前情境的網頁操作與相關查詢；一般房東人工回覆保留文字。
- `functions/line/` 集中訊息呈現、身分判斷與選單建立。`menu-items.json` 同時供底圖、點擊區域與設定頁三種預覽使用。`line_configs.richMenuIds` 保存未綁定／租客／房東選單，未綁定引導為預設；建立時更新已綁定者，加入好友、綁定或傳訊時依角色切換。租客身分與綁定碼須屬於目前房東；建立失敗清除新選單，保存失敗還原舊預設；個別切換失敗會提示下次傳訊重試。
- Bot 連結的帳單／用電、合約、公告、報修、租客資料及相關入口統一頁首與手機樣式；帳單手機摘要採墨黑底與霧金金額。未登入時保留原入口，登入後只回到同角色頁面；電費直接開啟帳單的 `tab=meter`，同頁切換同步網址。儲存 LINE 設定使用 merge，保留通知綁定與角色選單資料。
- 圖文選單使用內嵌 OFL 中文字型子集與 SVG 圖示，三種底圖均可離線產生。更新選單文案時須同步字型子集，見 `functions/line/fonts/README.md`。
- 驗證：733 項前端與 53 項 Node 測試、型別檢查及正式建置通過，Cloud Functions 模組可載入。以本機模擬器與示範資料檢查房東／租客入口的手機及桌機畫面、360px 帳單與深色文字、同頁用電切換、登入返回原入口、LINE 設定欄位保留；簽署入口使用模擬 API 檢視，未執行正式簽署或 LINE 發送。
- 2026-10-09 已部署 Hosting 與 `lineWebhook`、`setupLineRichMenu`、`removeLineRichMenu`、`sendLineBillNotifications`、`notifyBillCreated`、`notifyAnnouncementCreated`、`scheduledReminderDaily`、`submitRenewalResponse`、`notifyTenantRenewal`、`onReviewCreated`、`budgetAlert`、`dailyUsageCheck`、`submitContractSignature`，13 個函式皆更新成功。重新執行 786 項測試、型別檢查及正式建置通過；正式站首頁、JS／CSS 與 Service Worker 回應 200，資產版本與本機建置一致。Rules／Indexes 未變更。仍需至「系統設定 → LINE」重新產生三種選單，並確認 LINE 實機呈現與正式頻道切換。

### 2026-10-08 無縫續約沿用完整月租週期

- 月繳、同一租客與合約、租金不變且新約緊接舊約翌日時，出帳規劃使用連續租期，避免續約交界被拆成末期與首期按日計租。例如舊約 2026/10/23 到期、新約 10/24 開始、每月 12 日繳費，10/12～11/11 仍收完整月租 5,500 元。
- 出帳交易新增讀取房東合約；續約接續時保存 `contracts.rentContinuityStart`，再次同租金無縫續約沿用，漲租、間斷或非月繳時清除。一般入住與退租維持原判斷，既有帳單不自動修改；本次未修改正式資料。
- 驗證涵蓋續約接續前後預覽／出帳、防止重複收費、續約變更後拒絕舊預覽、錯誤關聯、一般首末期計租與多次續約。建置與 Firestore 模擬器測試通過。此修正須部署 `generateMonthlyBills`、`promotePendingRenewal`、`scheduledReminderDaily`，僅部署 Hosting 不會生效。

### 2026-10-08 簽署連結補填租客資料

- 遠端簽約流程改為證件驗證 → 補填資料 → 預覽完整合約 → 簽名。電話與戶籍地址必填，通訊地址留空同戶籍，Email、緊急聯絡人、保證人選填；修改資料會清除簽名與同意勾選。房東核對與查閱視窗顯示補填摘要。
- `functions/signing/details.mjs` 為前後端共用白名單、格式與長度驗證；`submission.mjs` 同交易保存資料、簽名、`tenantDetailsSubmittedAt` 與連結使用狀態，重查過期／鎖定／簽署狀態，不更新租客主檔。舊版頁面未送資料時保留原欄位。新頁面以 `tenantDetailsVersion: 1` 確認後端支援，避免補填資料被舊後端忽略。
- 補填地址與保證人資料套用 HTML 跳脫；Email、緊急聯絡人供本次合約核對，不新增合約條文。`npm run build` 納入簽署交易與驗證測試。部署需先更新 `getContractForSigning`、`submitContractSignature`，再部署 Hosting；Rules 不需變更。
- 驗證：731 項前端測試與 35 項 Node 測試、型別檢查、正式建置通過；以本機模擬 API 實際檢查手機簽署頁的驗證、補填、預覽、修改後重簽與送出。未對正式資料執行簽署。

### 2026-10-08 部署確認預設繼續

- `dev.bat` 部署選項 5～8 的確認提示改為 `Y/n`，直接按 Enter 即繼續，輸入 `n` 取消；每次詢問前重設 `confirm=y`，避免沿用前次答案。

### 2026-10-08 簽署連結的簽名尺寸修正

- 共用 `Signature.vue` 儲存時透過 `vue3-signature.toTrimmedDataURL('image/png')` 裁除筆跡外的空白，避免手機滿版畫布在續約連結簽署後縮進合約的 60px 簽名欄，造成筆跡過小；空白畫布不允許確認。適用於修正後的新簽名，既有合約簽名不自動變更。

### 2026-10-07 版權聲明與版本號

- 登入頁卡片下方與房東／租客／管理員側邊選單登出按鈕下方顯示版權聲明與版本號；租客手機版改於內容底部顯示。共用 `AppCopyright.vue`，年份自動更新，版本統一讀取 `package.json`，起始版本為 `1.0.0`。
- `dev.bat` 選項 9 可更新修正版（patch）、功能版（minor）或重大版（major），透過 `npm version --no-git-tag-version --ignore-scripts` 同步版本與鎖定檔，不自動 commit、建立 tag 或部署；選項 7／8 建置時帶入新版本。

### 2026-10-05 按日計租與延後收款

- 月繳租約首月從起租日計至下期繳費日前一天，末期在計費期間內退租時按日計租；跨月依各月天數分段計算，帳單標示計費期間。首月已收租金轉為預收餘額沖抵。
- 房東可在「租客管理 → 租客側欄 → 基本資料」設定、修改或移除協議提前退租日。租客文件的 `earlyMoveOut` 綁定當期租約及原租期；退租日須落在起租日至原到期日前一天。原合約日期仍供查閱。已有排程續約時須先取消；有效的協議日期也會擋下續約排程及接續。
- 出帳採用協議日期作為租金迄日，月繳末期按繳費週期計至退租日（含當日），之後停開租金。既有租金帳單仍供核對及手動調整，非月繳遇不足整期會提醒手動結算。辦理退租會帶入協議日期與提前退租原因，請先確認末期租金後再完成點交結算。
- 協議提前退租的押金扣款，以原約定一個月押金為基準，自實際退租日隔天算至原合約迄日。各段按所在月份實際天數計算，跨月加總後四捨五入，扣款上限為原約定的一個月押金及已收押金。財損、水費與電費分項列在結清單；管理員結算由伺服端重算核對，房東退租交易使用同一操作識別碼寫入租約、租客、房源及結清紀錄。
- 2026-12-13 依提交 `b759737` 發布正式 Hosting，並更新 `generateMonthlyBills`、`adminOperations`、`adminLifecycle`、`promotePendingRenewal` 和 `scheduledReminderDaily`。正式首頁、租客與退租介面資產、Service Worker 的 SHA-256 與本機建置一致，4 個 callable 函式均正確拒絕未登入請求。實際出帳與押金結算已在本機 demo 模擬器驗證。
- 尚未收清的待收／逾期收入帳單可延後收款，保留原截止日與每次異動紀錄；約定收款日（含當天）前不列入逾期與前期欠款，另列延後收款。

### 2026-09-17 房東儀表板手機版精簡

- 手機版改為行動優先資訊層級：本月下一步 → 未繳／逾期 → 房源摘要 → 提醒、用電與報修；桌機版維持原有完整卡片與排列。
- 頁首與新租客上線入口縮短高度；新增房源改為圖示按鈕。月工作清單預設只顯示下一個未完成項目，可展開完整四步。
- 帳務手機版只突出未繳人數與逾期筆數；房東個人卡收斂為四項房源統計；用電排行預設收合，空報修區縮短。

### 2026-09-17 水費（多房東階段二，ADR-009）

- 規則在 `functions/billing/water.mjs`（前後端共用，前端經 `utils/financials/water.ts` 匯入，型別 `water.d.mts`）：建物 `properties.waterSettings{mode: landlord|fixed|split|tenant_direct|unset, basis: room|person, fixedAmount}`，未設定時依合約範本 `feeWater` 推定（房東負擔→landlord、租客負擔→unset）；房間 `rooms.waterMode`（independent 獨立水號＋`waterNo`／tenant_direct）覆寫建物；租客 `tenants.occupants` 居住人數（預設 1）。
- **固定月費**：`planner.mjs` 在開租金時同批另開「水費」帳單（涵蓋期間同租金、金額＝月費×月數×人數、寫 `propertyId`），預收沖抵順序改為 租金→水費→電費→公共電費；未設定的建物出帳預覽會警告、不開水費。`service.mjs` 另讀 `properties` 與 `contract_templates/{landlordId}`。
- **台水帳單**：帳務「更多 › 台水帳單」（`WaterBillModal`）選整棟或獨立水號房間、計費期間、金額，`utils/financials/waterBilling.ts` 的 `planWaterBill` 依居住天數（每人時×人數）分攤，空房不列入分母、獨立水號與租客自繳房間不列入整棟；退租者用退租摘要日期；預覽可改金額，尾差房東吸收。`waterBillService.saveWaterBill` 同批寫 `water_bills` 主檔＋「台水帳單」支出＋各租客「水費」帳單（互存 `waterBillId`）；非均攤建物只記支出。刪除台水支出時一併刪主檔，已開的水費帳單保留。
- 合約第五條水費由 `waterContractText` 依建物／房間設定產生，存 `signed_contracts.waterFeeText` 隨合約凍結（`buildContractPayload` 優先採用）；合約範本的水費選項改為「預設」，僅用於未設定的建物。
- 帳務：類別「水費」（收入）、「台水帳單」（支出）的顏色、統計、手動記一筆選項；分析頁新增「水費盈虧」（`summarizeWater`，本月逐棟台水支出 vs 開出／已收水費）；年度損益的代收代付開關納入水費；租客端「台水帳單」顯示為水費。
- 介面：建物編輯表單「水費」區塊、建物卡片顯示水費方式（未設定紅字提醒）、房間表單「水費」覆寫、租客新增／編輯／上線精靈「居住人數」。

### 2026-09-17 以建物為主的房源建立（多房東階段一）

- 建物與台電總表資料仍獨立（一棟可多電號），操作以建物為主：`properties.meterGroupId` 指向同名總表，樓層＝該總表子群組。新增建物（`buildingService.createPropertyWithMeterGroup`）同時建總表；舊建物第一次用到時沿用 `seededFromGroupId` 或自動補建（`ensurePropertyMeterGroup`）。
- 批量建立：`components/rooms/BatchRoomWizard.vue`（建物分頁「新增建物」兩步驟、卡片「批量新增房間」、房源分頁「批量新增」）。樓層範圍＋每層間數（可逐層調整）＋房號規則（樓層＋兩位序號／樓層＋字母，前後綴）產生預覽，可逐列改房號、租金、坪數、格局或刪列；缺的樓層子群組以「4F」建立（既有「4樓」視為同層）。房間建為待租、不公開、無照片，寫入前重新讀取房號再比對。規則在 `utils/roomBatch.ts`（11 項測試）。
- 同一房東房號必須唯一（`roomNameKey` 忽略空白、大小寫、全形）：系統多處以房號文字對應房間，重名會安靜地對錯房。批量與單間存檔都檢查；改用房間 id 全面對應列為技術債。
- 單間表單：「所屬建物」（新增必填，可原地新增建物）＋「樓層」（該建物總表子群組，可新增）取代原「所屬電表群組」；選建物帶入地址。`propertyId` 僅在表單確實改變時才寫入（`saveManagedRoom` 的 `propertyChange`），避免舊表單覆蓋建物分頁的指派。
- 照片改為公開刊登時才必填；不再把 Unsplash 圖存成封面，舊資料的該圖以 `utils/room.ts` 的 `roomCoverImage`／`roomPhotos` 視為無照片，卡片顯示「尚無照片」。建物分頁的「自動建立」提示改為僅在有未歸屬房間時出現。

### 2026-09-17 新房東資料匯入（現況接管＋歷史遷移）

- 2026-10-08 提供 `outputs/landlord-import-20261008-01a11a45/新房東現況匯入範例.xlsx`：7 張符合現況匯入格式的資料表、填寫說明，以及不自動匯入的總表／水表整理表；全為虛構資料。9 張工作表已檢視，使用現有畫面讀檔邏輯與純函式驗證通過，未寫入正式資料。水表度數、台電總表電號與公共電表不在現況匯入支援範圍；歷年帳單及付款仍使用歷史遷移範本。
- 入口：「系統設定 → 資料匯入中心」（`views/landlord/DataImport.vue`）與「歷史資料遷移」（`HistoricalImport.vue`），多工作表 Excel 範本、先預覽再寫入，零錯誤才可匯入；不建立登入帳號、不保存原始 Excel。
- **讀檔**：一律 `sheet_to_json(raw:true)` 取原始值，再由 `utils/importCells.ts` 正規化（見 BF-016）：日期序號用 `SSF.parse_date_code`、文字日期接受 `/`、`.`、民國年；數字接受千分位、全形、NT$；電話補回被 Excel 吃掉的開頭 0。共用讀寫在 `utils/importWorkbook.ts`。xlsx 升級為 SheetJS 官方 0.20.3（npm 版 0.18.5 有原型污染與 ReDoS 漏洞）。
- **現況接管**（`utils/landlordImport.ts`）：`buildLandlordImportPlan` 跨表驗證（建物／房號正規化唯一且不得與系統既有重複、水費方式與繳費週期接受中文、未結清帳款類別限系統類別、預收必須掛在現役租客、日期真實存在、數字無法辨識即報錯）；`planLandlordImportWrites` 產生全部文件：租客寫齊 `paymentFrequency`／`depositMonths`／`leaseDuration`／`paymentStatus`／`contractId`，租約含 `deposits`（押金已收、不含首月租金，共用 `utils/tenantRecords.ts`，舊的 `TenantImportModal` 也改用），建物寫 `meterGroupId` 與水費設定（留空則依範本推定）。電表讀數選填，只寫 `rooms.lastMeterReading/lastMeterDate` 當抄表起點，**不建立抄表紀錄**（原本會產生 0 元紀錄，鎖住當月抄表並干擾雙月累計）。
- **租金已繳至**：租約欄位 `rentPaidThrough`（YYYY-MM）存於租客，`planner.mjs` 的 `paidThroughCoverage` 視同一張涵蓋到該月的租金單，已繳月份不重收、之後從下個月接續週期。
- **歷史遷移**（`utils/historicalImport.ts`）：舊系統鍵（不分大小寫）串連租客／帳單／付款，並比對已匯入的鍵擋下重複匯入。付清記 `completed`，未繳清記新狀態 `archived`（歷史未結，`financials/types.ts` 有標籤）——所有催繳、前期欠款、自動逾期與 LINE 欠費查詢只撈 pending／overdue／waiting_confirmation，因此不會被催繳。歷史租客不寫 `room`／`roomId`（沒有起租日會讓電費判定「租期不完整」），舊房號與目前房號相同時帳單帶 `roomId`／`propertyId`。
- **寫入與復原**（`services/landlordImportService.ts`）：寫入量 ≤ 450 筆時單一 batch（全有或全無）；超過時分批，任一批失敗即刪除已提交的批次並標 `rolled_back`（只刪已提交者：規則對不存在的文件拒絕刪除）。自動復原失敗停在 `failed`，匯入紀錄（`components/import/ImportRunList.vue`）可依 `importRunId` 清除；超過 10 分鐘仍 `running` 的中斷任務亦可清除。寫入前重新比對既有建物、房號與舊系統鍵。

### 2026-09-17 投資試算建物彙總

- 房東「投資試算」可切換「建物」或「單一房源」。選建物時依 `rooms.propertyId` 納入該棟所有房間，自動加總月租、購入成本與坪數；各房間明細可見，未指派房間的建物會提示先在房源管理補建物歸屬。購入成本沒有房間資料時，保留房東手動輸入值。

### 2026-09-16 合約範本改版（復興路版本）

- `contractTemplate.html`（前端與 functions 兩份同步，`TEMPLATE_VERSIONS.Contract`／`CONTRACT_TEMPLATE_VERSION` = 2）改依 `docs/contract_template.md`（由 Word 復興路版本整理）：勾選項以 ■／□ 呈現，補契約審閱權、立契約書人完整資料（地址、保證人）、四份附件。附件重新編號：一 現況確認書（含附屬設備）／二 轉租同意確認書（空白，同意轉租時出具）／三 承租人負責修繕確認書／四 退租賠償價目表；第七條（寵物）保留系統原有約定。已簽合約使用凍結的 `templateHtml`，不受影響。
- **條文共用、附件依建物**：`properties.contractTerms`（`utils/contractTerms.ts`）存第一條全部／部分出租、附件一勾選、修繕明細、賠償價目表；「房源管理 → 建物」卡片的合約圖示開 `PropertyContractTermsModal` 編輯，可一鍵套用復興路版本。未設定的建物用預設（現況全無、沿用範例清單）。`ContractForm` 依房號 → 房間 → 建物帶入，簽署時凍結進 `signed_contracts.contractTerms`。
- 填值集中於 `utils/contractPayload.ts` 的 `buildContractPayload`（費用文字、繳款週期、轉帳資訊、勾選與附件表格 HTML、空簽名透明圖；自由文字先跳脫），預覽、本地列印、伺服端 PDF、租客首頁、退租封存共用，取代原本四份各自組的 payload。
- `Preview.vue` 改為以 iframe 渲染範本本身（畫面即列印內容），不再有「點擊簽名」：房東只在 `LandlordSignatureField`（含解鎖）簽、租客只在各頁的簽名按鈕簽。
- 簽約表單新增承租人戶籍／通訊地址、出租人地址、保證人（選填）；出租人地址預設取「系統設定 → 帳戶」新增的通訊地址（`users.address`），收款帳戶取 `users.bankInfo`。遠端簽約的 `SIGNING_FIELDS` 一併開放這些欄位與凍結範本，租客看到的就是要簽的版本。

### 2026-09-16 遠端簽約＋建物支出

- **遠端簽約**：電子合約「新建合約」可改按「傳送簽署連結」。建立 `signed_contracts`（`status: awaiting_tenant`，內容當下凍結、雙方簽名留空），由 `createContractSignLink` 發一次性連結 `/sign/:code`（7 天、送出即失效、重發作廢舊連結、證件號碼錯 5 次鎖定）。租客免登入開啟（`views/SignContract.vue`）→ 輸入合約上的證件號碼 → 閱覽並簽名 → `submitContractSignature` 寫入簽名、轉 `awaiting_landlord`、視同租客已確認，並以 LINE 通知房東（有綁定時）。房東端側邊欄「電子合約」顯示待核對數（`notification` store 監聽），合約記錄「核對並簽名」後才轉 `signed`、處理重疊合約的「已被取代」並開啟列印；也可退回重簽（清除租客簽名並重發連結）或取消待簽合約。
- 簽署中的合約不生效、不取代他人（`utils/signedContract.ts` 的 `isPendingSignature`）；租客「我的合約」不顯示待租客簽名者，租客首頁與退租結清的合約 PDF 略過未簽完者。無 `status` 的舊資料視為已簽。上線精靈維持現場簽約，不提供連結。
- **建物支出**：帳務「記一筆」選支出時可指定「所屬建物」，寫入 `bills.propertyId`（年度損益本來就以此優先歸棟）；選了建物對象可留空，自動記為建物名稱。僅單棟，跨棟請分開記。

### 2026-09-14 操作說明頁

- 公開路由 `/guide`（`views/Guide.vue`，免登入、不掛 Layout），分房東／租客／找房訪客／管理員四個分頁，`?role=` 決定分頁，未指定時依登入角色、未登入為訪客。
- 內容資料集中於 `components/guide/guideContent.ts`（型別 `GuideRole`／`GuideSection`／`GuideRoleContent` 在 `types/index.ts`）：每角色含流程總覽（點擊捲動到章節）與章節（位置、摘要、步驟、提示、`routeName`）。步驟順序即示意圖編號；登入且角色相符時顯示「前往此頁」。
- 示意圖 `components/guide/GuideIllustration.vue` 以 Tailwind 繪製簡化介面（不用截圖、不含真實資料），依 `name` 切換 23 張，支援深色模式，窄螢幕改單欄。改版 UI 或按鈕名稱時需同步更新內容與示意圖。
- 入口：房東側邊欄底部、租客側邊欄底部與手機頂列、管理員選單、找房頁頂列。

### 2026-09-14 房源列表檢視

- 房源管理可切換卡片／列表（`localStorage.roomManagementViewMode` 記住），共用篩選與搜尋。
- 列表元件 `src/components/rooms/RoomListView.vue`：房號、狀態、租客＋到期＋租約標籤、租金坪數格局、刊登＋照片數、編輯／詳情；點列展開照片縮圖（一次一列，標示封面），點縮圖開燈箱（左右切換、方向鍵、Esc）。手機版次要欄位與操作收進展開區。

### 2026-09-13 簽署合約唯一生效

- `signed_contracts` 狀態改由 `src/utils/signedContract.ts` 統一判定（房東合約記錄與租客我的合約共用）：待生效／生效中／已被取代／已到期，以台灣日期判斷。
- 同一承租人（帳號 → 證件號碼 → 姓名＋房號）租期重疊時僅一份生效：電子簽署與紙本上傳前檢查，提示確認後新合約與舊合約 `supersededBy`／`supersededAt` 同批寫入（`signedContractService.ts`）；舊資料無標記時以較晚簽署者為生效。續約租期不重疊，顯示待生效。
- 修 `TenantList.saveTenant`：租客綁帳號後以 `tenantId` 查不到舊合約（綁定前建立者無此欄位）時改以 `tenantDocId` 再查，避免重複建立有效 `contracts`（401／403／504／test 因此各有兩份有效合約而顯示「資料待確認」）。
- 已校正正式資料（單次 commit＋updateTime 前置條件）：四間舊合約改 `inactive` 並記 `supersededBy`，保留 `tenants.contractId` 指向者；401／403 已收押金紀錄（2026/5/4）搬至保留合約；504 房源 leaseEnd `2026-08-31`→`2027-08-31`。回讀確認已無房號重複的有效合約。

### 2026-09-13 房源租約一致性

- 房源管理以同房東的唯一有效 `contracts` 為租期依據，優先以 `roomId` 關聯，舊資料僅在房號唯一時配對；缺漏或多份有效合約顯示「資料待確認」。
- `promotePendingRenewal` Callable 與每日排程共用 `functions/renewal/service.cjs`，以交易同步合約、租客、房源並補齊 roomId。當期到期日含當天，新租期不提前接續；任一更新失敗即全數回滾並保留 pendingRenewal。
- 房源新增租約篩選、租客搜尋、下一期提示與目前合約入口；以台灣日曆日期判斷到期，跨日／回到視窗時更新。
- 編輯房源採可編輯欄位白名單，不寫回租期、租客、房東或建物歸屬；交易偵測出租狀態已變更，避免舊表單覆蓋。
- 已以交易校正正式房源快照：501 到期日 `2027-08-21`、503 到期日 `2026-12-31`；僅更新這兩間的 leaseEnd／updatedAt，重新讀取確認與目前租約一致。
- 驗證：`src/utils/roomLease.test.ts`、`npm run test:renewal:emulator`（僅 demo Firestore）；部署需包含 `promotePendingRenewal`、`scheduledReminderDaily` 與 Hosting。

| 層次 | 技術 |
|------|------|
| 前端框架 | Vue 3 + TypeScript + Vite |
| 狀態管理 | Pinia |
| 路由 | Vue Router 4（history mode，role-based guard） |
| 樣式 | Tailwind CSS 4 |
| 後端 | Firebase Cloud Functions v2（Node.js，asia-east1） |
| 資料庫 | Firebase Firestore |
| 認證 | Firebase Auth（Email/Password + Google）|
| 儲存 | Firebase Storage |
| 部署 | Firebase Hosting（PWA，sw.js + manifest.json） |
| 監控 | Sentry（@sentry/vue） |
| PDF | Puppeteer + @sparticuz/chromium（Cloud Function） |
| LINE Bot | @line/bot-sdk，多房東架構（?lid= 參數） |
| Excel 匯入 | xlsx 套件 |
| 單元測試 | Vitest（`environment: 'node'`，純函式；已接入 `npm run build` 作為部署前 gate） |

---

## 目錄結構

```
rental-system/
├── src/
│   ├── views/
│   │   ├── auth/          # Identity, Login, Register, Onboarding
│   │   ├── landlord/      # 房東所有頁面（共 14 頁）
│   │   ├── tenant/        # 租客頁面（共 6 頁）
│   │   ├── admin/         # 管理員頁面（共 5 頁）
│   │   ├── explore/       # 公開找房 / 房東 Profile
│   │   └── Guide.vue      # 操作說明（公開，依角色分頁）
│   ├── components/
│   │   ├── dashboard/     # Dashboard 小元件（6 個）
│   │   ├── financials/    # 帳務元件（7 個：月份/帳單/台電/列印/歷史/稅費/年度）
│   │   ├── rooms/         # 建物管理（PropertyTab, PropertyFormModal）、房源列表（RoomListView）
│   │   ├── guide/         # 操作說明內容（guideContent）與示意圖（GuideIllustration）
│   │   ├── tenants/       # 租客元件（TenantStatModal, RentSubsidyFields, PurgeConfirmModal）
│   │   ├── inspection/    # 雙方點交（Draft/TenantConfirm/LandlordReview/Sign/PhotoCapture/…）
│   │   └── meter/         # 抄表元件（2 個）
│   ├── stores/            # Pinia：auth, bill, notification, toast, user
│   ├── services/          # Firestore CRUD：bill, meter, repair, room, tenant,
│   │                      #   announcement, meterGroup, publicMeter, property, propertyCost
│   ├── utils/meter/       # 電費計算純函式 + 單元測試（calc / groups / sections / billing）
│   ├── utils/financials/  # 帳務純函式 + 單元測試（tenantGroups / electricity /
│   │                      #   propertyCosts / incomeTax / annualSummary / reminders）
│   ├── utils/             # 其他純函式 + 測試（inspection 狀態機 / inspectionPdf /
│   │                      #   imageCompress / photoQueue / tenantAccount / inventory）
│   ├── router/            # 路由設定（含角色守衛）
│   ├── firebase/          # Firebase 初始化與模擬器自動切換
│   ├── layouts/           # LandlordLayout, TenantLayout, SuperAdminLayout
│   └── types/             # TypeScript 型別與 Enum（index.ts）
├── functions/
│   ├── index.js           # 所有 Cloud Functions
│   └── templates/         # HTML 合約 / 收據範本（3 個）
├── public/                # PWA：sw.js, manifest.json, 圖片
├── firestore.rules        # Firestore 安全規則
├── firebase.json          # Firebase 配置
├── .env.development       # 本地開發環境變數
├── .env.production        # 正式環境變數
└── emulator-data/         # 本地模擬器持久化資料
```

---

## 資料庫 Schema（Firestore Collections）

| Collection | 主要欄位 |
|------------|---------|
| `users` | uid, role('landlord'\|'tenant'\|'admin'), landlordId? |
| `rooms` | id, name, status('occupied'\|'vacant'\|'maintenance'), landlordId, floor, rent, deposit, tenantId, tenantName, isPublic?, subGroupId?(電表子群組), **propertyId?(所屬建物)** |
| `property_costs` | id, landlordId, type('房屋稅'\|'地價稅'\|'火災險'), periodStart/periodEnd(所屬期間，與繳款日分開), amount(稅單總額), allocations[{propertyId, amount}](加總須等於 amount), dueDate, paidAt?, docNo?, attachmentUrl?, billIds[](落帳產生的 bills，供同步/回收)　※**無論繳沒繳都存在；只有標記已繳時才依 allocations 落帳到 `bills`**，因帳務頁「本月支出」不看狀態、月內全算，未繳先落帳會讓當月支出提前虛增 |
| `properties` | id, landlordId, name, address?, meterGroupId?(對應電表總表), waterSettings?(水費設定，見 functions/billing/water.mjs), contractTerms?(合約附件設定，見 utils/contractTerms.ts), houseTaxNo?(房屋稅籍), landNos?[](地號，一棟可多筆), fireInsurance?{insurer,policyNo,startDate,endDate,amount}, publicWelfare?[{year,houseTax,landTax,incomeTax,docNo,validFrom,validTo}], seededFromGroupId?(遷移冪等標記)　※**建物＝稅／險／公益出租人的歸屬單位，與 `meter_groups`（台電總表）是兩個獨立維度**：台電按電號寄帳單，一棟可能兩個電號、公共電表也可能跨棟 |
| `tenants` | id, uid, name, email, phone, landlordId, roomId, roomName, boundLandlordCode, status('active'\|'inactive'), moveInDate, paymentFrequency('monthly'\|'quarterly'\|'semiannual'\|'yearly'), **credit?(預收餘額，生成帳單時自動沖抵、退租時併入退款), creditLog[]?**, **rentSubsidy?{hasSubsidy, from, to, docNo}**（政府租金補貼＝公益出租人資格的**事實來源**，與 `properties.publicWelfare`（稅捐處實際核定年度）分開存，兩者不一致時系統提示落差） |
| `bills` | id, propertyId?(所屬建物；稅費落帳、建物支出、水費與台水帳單寫入), waterBillId?(台水帳單與水費帳單的主檔), tenantId(租客 uid，手動建立的租客為 null), relatedTenantDocId(tenants 文件 ID), landlordId, target(`姓名 房號` 字串), date(YYYY-MM-DD), type('income'\|'expense'), category('租金收入'\|'電費'\|'公共電費'…), description, amount, status('pending'\|'waiting_confirmation'\|'completed'\|'overdue'), dueDate, paidAt, relatedUsageId?, history[], paymentProofUrl?, ecpayOrderId?, paymentMethod?, paymentGateway?, **paidAmount?(部分付款已收；未設者 completed 視為全額), payments[]?({amount, date, source('manual'\|'credit'), note?, at}), coverFrom?/coverTo?(租金單涵蓋起訖月 YYYY-MM；舊單由摘要反推)**　※**無 tenantName / roomName / month 欄位**，租客資訊須以 relatedTenantDocId / tenantId 反查 `tenants` |
| `payment_proofs` | id, billId, tenantId, landlordId, imageUrl, uploadedAt, ocrRaw?(預留), matchResult?(預留), status('pending'\|'approved'\|'rejected') |
| `repair_requests` | id, tenantId, tenantName, landlordId, roomId, type, description, status('pending'\|'processing'\|'resolved'), priority('low'\|'medium'\|'high'), imageUrl |
| `meter_readings` | id, landlordId, roomId, roomName, reading, previousReading, usage, readingDate, meterType?('public'=公共表, roomId=public_meters id), subGroupId?, cycle?('monthly'/'bimonthly'), cycleIndex?(1/2) |
| `meter_groups` | id, landlordId, name(台電總表), subGroups[{id, name(4樓/5樓)}] |
| `public_meters` | id, landlordId, groupId, subGroupId, name, landlordPays, lastMeterReading, lastMeterDate |
| `announcements` | id, landlordId, title, content, pinned |
| `messages` | landlordId, tenantId, content, source('line'\|'web'), ... |
| `contracts` | id, landlordId, tenantId, ... |
| `contract_templates` | doc ID = landlordId，HTML 範本 |
| `signed_contracts` | id, landlordUid, 簽署資料, supersededBy?(取代它的新合約 id), supersededAt?, status?('awaiting_tenant'\|'awaiting_landlord'\|'signed'；無此欄＝已簽), contractTerms?(簽署時凍結的建物附件), landlordAddress?, tenantAddress?, tenantMailAddress?, guarantor*?, bankCode?/bankAccount?/bankAccountName?, signLinkSentAt?, tenantSignedAt?, landlordSignedAt?, returnedAt?　※遠端簽約時 `signedAt` 建立時先寫入（供排序），房東簽署生效時覆寫 |
| `contract_sign_links` | 遠端簽約連結：code(doc id), contractId, landlordId, expireAt(7 天), usedAt?(一次性), failedAttempts(≥5 鎖定)　※**前端完全禁止讀寫**，同 `tenant_activations` |
| `water_bills` | id, landlordId, scopeKind('property'\|'room'), propertyId, roomId?, targetName, periodStart/periodEnd, amount, mode('split'\|'independent'\|'record_only'), basis, shares[{tenantDocId,label,days,people,amount}], remainder(房東負擔), expenseBillId, incomeBillIds[], date |
| `line_configs` | doc ID = landlordId，LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN |
| `line_bindings` | 綁定碼，uid, expiry |
| `tenant_activations` | 租客帳號啟用連結：code(doc id), tenantDocId, uid, landlordId, expireAt(7 天), usedAt?(一次性)　※**前端完全禁止讀寫**，發放與兌換全由 Cloud Function 處理——它等同鑰匙，可列舉則二次驗證形同虛設 |
| `inspections` | id, landlordId, tenantDocId, tenantId?(Auth uid，點交當下未必有帳號), roomId, roomName, type('movein'\|'moveout'), status('draft'→'tenant'→'review'→'signing'→'signed'), items[{key, kind('asset'物品可計賠\|'condition'屋況僅存證), name, quantity, unitPrice, tenantCondition, landlordCondition?, finalCondition?, dispute('agreed'\|'disputed'\|'resolved'), reasons?[](瑕疵原因快捷選項), note?, landlordNote?, photos[{id,thumbUrl,origUrl?,pending?}], baseline?{condition,note,photos}(**僅退租**：入住當時的狀況與照片，供現場逐項對照)}], signatures{tenant,landlord}, completedAt?, origPurgedAt?　※**房東二次確認時不覆蓋租客判定**，而是標歧異並記自己的主張，協調後收斂為 finalCondition，三個值全部留底；只要還有 `disputed` 就進不了簽名。完成時同步回寫 `tenants.moveInInspection` 摘要（**僅 asset**，否則單價 0 的屋況項會污染退租賠償表），`MoveOutWizard` 因此不需改動 |
| `reviews` | id, landlordId, rating(1-5), isVisible, landlordReply |
| `public_profiles` | doc ID = uid，公開資訊（lineBotId 等） |
| `taipower_bills` | 台電帳單記錄，landlordId, month(迄月), amount, usage, groupId(所屬台電總表) |
| `settings` | 全域系統設定（房東可讀寫） |
| `bill_generate_logs` | 帳單生成紀錄，landlordId, month, generatedAt, billCount, items[] |
| `maintenance` | 舊版報修（已被 repair_requests 取代，規則仍保留） |

---

## 已完成功能

### 認證系統
- Email/Password 登入與註冊
- Google OAuth 登入（signInWithPopup，避免 PWA service worker 干擾）
- 角色選擇（Onboarding 流程）
- 路由守衛（依 role 分流）
- Admin 模擬房東身份（impersonation，effectiveUid）

### 房東系統
- Dashboard（財務概覽、月度任務、用電概況、報修摘要、房東 Profile）
- 用電概況卡（2026-08-11，取代壞掉的「電表快速登錄」）：唯讀卡片，顯示本月抄表進度（分母＝在租房間＋公共電表，與抄表頁 `billableEntries` 同定義）、未抄清單、本月用電度數／電費、較上月增減％、用電排行（前 5 名含長條圖，公共表以紫色區分），底部保留前往抄表頁入口。舊的 `MeterQuickEntry.vue` 已刪除，其問題：讀 `rooms.currentMeter`（不存在，上期度數恆為 0）、寫 `meter_readings` 用 `{reading, date, type:'manual_quick'}` 缺 `periodEnd`／`usage`／`cost`（查詢與帳單生成皆讀不到，形同孤兒文件）、回寫 `rooms.currentMeter`／`lastMeterUpdate` 而非 `lastMeterReading`／`lastMeterDate`（基準度數未更新）
- 房間管理（新增/編輯/刪除房間，狀態追蹤；租期以唯一有效合約為準並可依租約狀態篩選；卡片／列表檢視切換，列表點列展開照片與燈箱）
- 租客清單（新增/管理租客，綁定房間，解除房間綁定，刪除租客）
- 財務管理（帳單建立、收款記錄、台電帳單、統計圖表）
- 電費盈虧分析卡（2026-07-13 接回，Ver1.4 重構時意外斷線；2026-08-21 大改，見下方「稅務與保險整併」）：**逐台電總表各一張卡**，期間錨定該棟台電帳單的迄月而非檢視月份；收入 = 該棟的電費＋公共電費帳單（實收依 isCollected）。位置在類別卡片與交易列表之間
- 繳費通知單列印（2026-07-13，未綁 LINE 租客的紙本過渡方案）：Financials「更多」→「列印帳單」Modal（月份＋房間勾選，預設全勾有帳單的房）；每房一頁 A4：本期項目（含已繳✓）、前期未繳紅字區、尚需繳納總額、電費計算標準區（方案/用電度數/平均每度/calcLog 計算過程）、繳費資訊（bankInfo）；範本 `src/templates/billStatement.html`（內嵌 PAGE 片段標記，前端逐房組頁）＋ functions 副本 `BillStatement` type；本地 printHtmlPdf 優先、伺服端 generatePdf fallback
- 抄表記錄（手動輸入 + Excel 批次匯入）+ 抄表歷史
- 電表群組計費（2026-07-12）：台電總表 → 樓層子群組 → 房間/公共電表三層結構；級距額度以群組內電表總數均分；公共電表電費 ÷ 子群組房數分攤（空房份額房東吸收、每表可設「房東負擔」）；生成帳單時自動產生獨立「公共電費」bill（防重複鍵 = 抄表id_roomId，缺抄表顯示警告）；抄表頁依樓層分區塊＋樓層小計；度數欄 Tab/Enter 直接跳下一欄、聚焦全選；未設群組自動 fallback 舊行為
- 累進電費對齊 Excel（2026-08-11）：`tieredConfig` 新增 4 項參數 —— `cycle`（單月獨立／台電雙月累積）、`cycleAnchor`（帳期第1月為奇/偶數月）、`dayScaling`（`full-month` 完整月不縮放，只有搬入搬出等不滿月才按比例縮小級距；`legacy` = 舊的 days/30；`none` 不縮放）、`minRate`（保底單價，預設 5 元/度，0 停用）。雙月制第 2 月改以「帳期累積度數」跑累進再扣掉第 1 月已收金額（第 1 月度數與金額由 `loadData` 的上月 `meter_readings` 帶入 `MeterEntry.cycleFirstUsage/cycleFirstCost`）。`defaultSettings.tiers` 更新為現行台電費率（夏 1.68/2.45/3.70/5.04/6.24/8.46、非夏 1.68/2.16/3.03/4.14/5.07/6.63）。新增 `normalizeSettings()` 補齊舊 Firestore 設定缺少的欄位（原本 `{...defaultSettings, ...snap.data()}` 淺合併會整包蓋掉 `tieredConfig`）
- 跨季級距拆分修正（2026-08-11）：`season: 'auto'` 且抄表期間橫跨夏月邊界（5/31、9/30）時，原本夏月段與非夏月段各自拿到「整期」的級距額度，等於低價級距被發兩次，金額低到比全用非夏月費率還便宜（100度少收 34%）。`calcPart` 改為接受 `share` 參數，級距用 `scaleFactor * share`，兩段依天數比例分攤額度；不跨季的期間結果不變
- 房間層電費方案「帶入全域設定」（2026-08-11）：房間的 `electricitySettings` 是整份設定的獨立副本，全域改費率不會連動，且畫面上看不出哪些房間過時。`types.ts` 新增共用的 `settingsFingerprint()`（mode/fixedRate/tieredConfig/tiers，欄位順序固定）。房間層設定 Modal 新增 `globalSettings` prop，開啟時比對，不同則顯示琥珀色提示與「帶入全域設定」按鈕（覆蓋 `local` 但不立即寫入，須按儲存），相同則顯示綠色一致提示。抄表列表同步標示：不一致的房間「個別方案」標籤與電費方案按鈕轉為琥珀色＋警告圖示，表格上方另有彙總橫幅列出所有不一致的房號
- 手動新增帳單歸戶修正（2026-08-11）：帳務「新增一筆」選租客時只寫 `target` 字串且格式為「房號 姓名」，而自動生成的是「姓名 房號」，`PrintBillsModal.belongsToRoom` 兩種比對都落空 → 手動帳單不會出現在繳費通知單（本期項目與前期未繳皆是；與 status 無關，該函式不濾 status）。修法：`BillTransactionModal` 選到租客時寫入 `relatedTenantDocId` / `tenantId`（自由輸入或清空時以空值解除綁定，用 `''`／`null` 而非 delete 才能讓 updateDoc 真的清除；以 `openedTarget` 判斷是否真被改動，避免開啟編輯時誤清既有綁定），`tenantsList` 補傳 `uid`；`belongsToRoom` 同時接受兩種 target 字串順序以救回既有資料
- 級距分母排除未分組電表（2026-08-11）：`roomCount` 原為 `meterData.length`（全部電表），未綁定子群組的房源（如測試房、其他物件）也被算進去，分母被灌大導致級距變小、電費高估。改為已建立子群組時只計入 `subGroupId` 在該群組內的電表，未建子群組則 fallback 全部（維持舊行為），並以 `Math.max(1, …)` 防除以 0。抄表頁另加紅色警示橫幅列出未綁定子群組的電表：它們雖已排除在分母外，但仍會套用此群組的累進參數計算（系統目前只支援單一台電總表，`calculateElectricity` 一律取 `meterGroups[0]`）；警示對象限 `billableEntries`（在租房間＋公共表），排除空房（本就不計費）與已改固定費率的房間（提前返回不受影響），確保橫幅只在真的會出錯時出現
- 繳費通知單「分別存檔」（2026-08-11，租客尚未綁 LINE 的替代通知方式）：原本只能合併成一份多頁 PDF（`printHtmlPdf` 一次呼叫 = 一個列印對話框）。新增逐房呼叫伺服端 `generatePdf` 產生獨立檔案（`繳費通知單-{房號}-{月份}.pdf`），逐筆進度顯示、單房失敗不中斷並回報失敗清單。配套：`generatePdf` 新增 `pdfMargin` 參數（未傳沿用原本 10mm），因 billStatement 範本的 `.sheet` 已是滿版 210×297mm，套 10mm 邊界會溢出產生空白頁；`firebase.json` 的 `/generatePdf` rewrite 補上 `"region": "asia-east1"`（函式非部署於預設的 us-central1）
- 編輯租客 Drawer 補回半年繳選項（2026-08-11）：`TenantList.vue` 的編輯 Drawer 繳費方式下拉漏了 `semiannual`（新增租客 Modal 與 ContractForm 都有，後端 `shouldGenerateBill`／`getBillingAmount`／`getBillingDescription` 也早已支援），導致既有租客無法改成半年繳、且原本是半年繳者開啟編輯時下拉顯示空白
- 多台電總表支援 — Phase A 計算層（2026-08-12）：`meter_groups` collection 本來就可存多筆、`public_meters.groupId` 早已存在，主要瓶頸在計算層寫死 `meterGroups[0]`。改動：`MeterGroupDoc` 新增 `officialMetersCount?`（原寫死 1）與 `electricitySettings?`；`MeterEntry` 新增 `groupId`；`types.ts` 新增 `UNGROUPED_ID`。載入時以 `Map<subGroupId, groupId>` 反查房間所屬總表（**rooms 僅存 subGroupId，靠此反查免除 schema 遷移**），公共表優先用自身 `groupId`。級距分母改為每群組獨立計算，未歸屬者自成一組不影響他棟；無任何群組時全部視為一組（維持舊行為）。設定優先序改為 房間個別 > 所屬群組 > 全域（`getRoomSettings`）；`cycleIndex` 由 computed 改為 `getCycleIndex(s)` 以支援各群組不同帳期；`calculateElectricity` 改用 `getRoomGroup(room)`。抄表存檔改記錄該筆實際採用的 `mode`／`cycle`／`cycleIndex`（原本一律寫全域值）並新增 `groupId`。`sections` 改為走訪所有群組的子群組，多群組時標題加上總表名稱。帳單分攤制的總表輸入區原本就是 `v-for="group in meterGroups"`，自動支援多顆。- 多台電總表支援 — Phase C 抄表頁群組頁籤（2026-08-12）：頂部新增總表頁籤（僅在 >1 顆時顯示），每個頁籤帶「已抄/應抄」徽章（綠=完成、橘=未完成），不必逐頁點開就知道哪棟還沒抄。`activeGroupId` 驅動 `scopedData`，`occupiedRooms`／`vacantRooms`／`publicEntries`／`billableEntries`／`totalEstimatedCost`／`sections` 全部限縮至目前總表；`sections` 只走該總表的子群組，標題不再需要總表前綴。統計卡改讀 `activeSettings`（群組層 > 全域），並顯示該組電表數與「專屬方案」標記；表頭與帳單分攤區塊同步改用 `activeSettings`／`activeGroup`。警示橫幅（未分組、個別方案過時）改用 `allBillableEntries` 維持跨總表。**儲存仍為全域**（`pendingSaveRooms` 不限縮），切換頁籤不會遺失已輸入但未儲存的度數
- 多台電總表支援 — Phase B 設定頁（2026-08-12）：`MeterSettingsModal` 群組管理由單一群組改為 N 顆總表，每顆可編輯名稱、`officialMetersCount`、子群組、公共電表，並可新增／刪除總表（刪除時連帶移除其公共電表、解除房間綁定）。新建總表使用暫時 id，儲存時先 `addMeterGroup` 取得真實 id 再以 `idMap` 重寫公共電表的 `groupId`。房間綁定改為跨總表的單一區塊，下拉以 `<optgroup>` 依總表分組。Modal 新增第三種模式：原本只有「全域」與「房間層」（`roomId`），現增加「群組層」（`groupId`，寫入 `meter_groups/{id}.electricitySettings`），`isScoped` / `scopeLabel` 統一兩種 scoped 模式的提示文案、差異比對與「重設為全域設定」。群組卡片的「電費方案」按鈕 emit `edit-group-settings`，由 `MeterReading.vue` 開啟第三個 Modal 實例（新建未儲存的總表會擋下並提示先儲存）
- 帳單分攤制總表資料持久化（2026-08-12）：`buildMeterGroups` 每次 `loadData` 都把 `masterCurrentReading`／`masterBillAmount` 重建為 `undefined`，而 UI 直接 v-model 綁在這個暫存物件上。後果是換月份或任何重載會清空輸入，之後若解鎖某列重新儲存，平均單價變 0 → 該筆電費被靜默歸零。改為沿用既有的 `taipower_bills` collection（`{month, usage, amount}` 正是分攤制所需），新增 `groupId` 欄位區分多顆總表；`getTaipowerBillsByMonth`／`upsertTaipowerBill`（同月同表已存在則更新，避免重複）；純函式 `applyMasterBills` 負責把帳單套進各總表，舊資料無 `groupId` 時僅在單一總表情況下採用，多表時不臆測歸屬。總表欄位改為 `@change` 即時寫回，不依賴「儲存紀錄」按鈕
- 電費計算單元測試與抽取（2026-08-12）：計算邏輯原本困在 `MeterReading.vue` 的 SFC 內、混著 Vue ref 無法測試。抽成 `src/utils/meter/` 三個純模組（`calc` 算錢／`groups` 歸屬與分母／`sections` 分區與彙總），Vue ref 依賴改為明確參數，`MeterReading.vue` 1197 → 920 行只保留注入元件狀態的薄包裝。導入 Vitest 並接入 `npm run build`，測試失敗即擋下部署（`dev.bat` 選項 7 既有的 errorlevel 中止機制自動生效）；另有 `build:nocheck` 逃生門。測試 225 項，含 24 項黃金測資（基隆 7 房 2026-07/08 真實金額，402/503 採系統正確值 701/4863，Excel 該兩格為手動覆寫）。過程中修正 5 個計算錯誤：
  1. `getFullMonthDays` 月底起算溢位（`new Date(2026,1,31)` 被正規化為 3/3），抄表日在月底者 2 月級距被縮小 10%，租客多付
  2. 計費期間日期無效時 NaN 一路外洩成 NaN 帳單金額，且因 `NaN >= minRate` 為 false 而靜默套用保底單價，等於無聲改用 5 元/度出帳
  3. 最高級距上限取自可編輯的 `tier.limit`（99999 只是哨兵值），房東改成 2000 則超過部分完全免費，房東少收
  4. 帳單分攤制總表資料未持久化，重載後清空，重新儲存時電費靜默歸零
  5. `officialMetersCount` 用 `??` 攔不到 0，為 0 時 `scaleFactor` 歸零使所有級距失效，全部用電落到最高費率（300 度 925 → 2538 元）
  另有 1 項政策變更：公共電表不再套用保底單價（保底對象為租客，走廊燈等低用量表會被拉抬數倍）。既有帳目金額全部未受影響。
- 出帳規則統一與測試（2026-08-12）：公共電費分攤原有兩份獨立實作 —— `sections.ts`（抄表頁預估）先加總再除、`Financials.vue`（實際出帳）逐表各自除，多顆公共表時每房差 ±1 元，房東看到的預估與實際帳單對不上。抽出 `src/utils/meter/billing.ts` 讓兩邊呼叫同一份 `publicMeterShare`／`sumPublicShares`，**統一採出帳側的逐表制**（不動任何已出帳金額、不動去重鍵 `readingId_roomId`、帳單維持每表一筆以保留明細）。同時把 `shouldGenerateBill`／`getBillingAmount`／`getBillingDescription` 三個租金週期函式從 `Financials.vue` 移入並補測試。測試 40 項，含一條跨層不變量：抄表頁顯示的分攤金額必須等於各表帳單金額之和
- 稅務與保險整併（2026-08-21～22，分六階段完成）：房屋稅按稅籍課、地價稅按地號課、火險按標的物保、公益出租人按門牌認定，而系統原本只有 `rooms` 平表，這四者的歸屬單位一個都不存在。新增 `properties`（建物）＋ `rooms.propertyId`，與 `meter_groups`（台電總表）刻意保持為**兩個獨立維度**——台電按電號寄帳單，一棟可能有兩個電號、公共電表也可能跨棟，硬綁遲早對不起來。
  - **建物管理**：房源管理加「建物」分頁（地址／房屋稅籍／多筆地號／火險保單／公益出租人逐年度分稅目核定、房間指派、未指派清單與 badge）。遷移由 `meter_groups` 自動種子＋房間經 `subGroupId → groupId` 回填，以 `seededFromGroupId` 保證冪等、不覆寫手動指派過的房間
  - **費用登錄**：`property_costs` 主檔（**所屬期間與繳款日分開**；跨棟稅單以 `allocations` 手動分攤並即時校驗加總，因地價稅按縣市合併開單可能涵蓋多棟的地）。入口在帳務管理「更多」→「稅費與保險」。**雙寫只在標記已繳時發生**——`stats.expense` 不看狀態、月內全算，未繳的稅單若先落帳會讓當月支出提前虛增；落帳依分攤一棟一筆（分棟損益才算得出來），取消已繳或刪除費用時依 `billIds` 回收
  - **年度損益**：帳務管理加「年度」分頁，年度 × 棟別的收支明細、各棟損益比較、綜所稅試算。年度帳單**另發查詢**（沿用既有 `(landlordId, date ASC)` 索引），不用月度那份 `limit(200)` 的監聽以免整年被截斷；歸棟優先取 `bills.propertyId`，舊帳單退回 `租客 → 房號 → rooms.propertyId` 回溯，斷鏈者集中於「未指定建物」不被吞掉
  - **提醒**：Dashboard `TaxReminderCard`（開徵未登錄／即將到期／逾期／火險到期／補貼到期／資格落差）＋ LINE 走既有 `scheduledReminderDaily`。房東端**只在里程碑日推**：稅費 14/7/3/1/0 天前、逾期每 7 天且最多兩個月、火險與補貼 30/14/7/1/0 天前——每日排程若逐日推，一個 14 天的窗會連轟 14 次、逾期更會無限期推下去
  - **公益出租人**：資格跟**門牌**走，**整個門牌每月共用一個 15,000 元免稅額**（不因分租多間而變成多份）。`tenants.rentSubsidy` 為資格的事實來源、`properties.publicWelfare` 為稅捐處實際核定的年度，兩者不一致時提示落差（有補貼租客但未登錄 → 可申請；已登錄但無補貼租客 → 待確認）
  - **綜所稅試算**：免稅額**先扣**、餘額再扣 43% 必要費用（順序影響甚鉅：收入 1,008,000、免稅額 180,000 時先扣得 471,960、後扣得 394,560）。電費是否計入租賃收入做成可切換（實報實銷代收代付 vs 定額收取），預設不計入
  - 規則全數抽為 `src/utils/financials/` 純函式並補測試：`electricity`(23)／`propertyCosts`(22)／`incomeTax`(18)／`annualSummary`(15)／`reminders`(34)，另 `propertyService.planRoomAssignments`(8)。全案測試 351 → 451 項
  - 順帶修正三處既有缺陷：①電費盈虧未依台電總表分棟（拿甲棟的帳單對全棟的電費收入，`taipower_bills.groupId` 早已存在但帳務頁從未寫入）②`RoomManagement.subGroupOptions` 只讀 `groups[0]` 的子群組（非第一棟的房間選不到自己的子群組，電費分攤與建物歸屬都會跟著錯）③稅率表在 `InvestmentCalculator` 與新模組各一份，改為共用 `incomeTax.ts`
- 帳務管理「依租客」檢視（2026-08-12）：收款時關心的是「這位租客繳了沒」，但清單是逐筆帳單（7 房 × 租金＋電費 = 14 列，加公共電費 21 列），要用眼睛找同一租客的兩筆。分頁列右側新增切換鈕（**預設開啟**，逐筆清單留給稽核時手動切換），依租客摺疊：一列顯示筆數／合計／待收，並提供一鍵收款批次標記該租客全部未收帳單；點擊展開看明細，仍可逐筆標記。待收的租客排前面、「其他（支出・台電帳單）」置底。分組僅為顯示層，收款狀態仍逐筆儲存於各自的 bills 文件。歸戶鍵優先 `relatedTenantDocId`，退回 `tenantId`、再退回 `target` 字串（早期手動帳單只有這個）。邏輯抽於 `src/utils/financials/tenantGroups.ts`（26 項測試，含「每筆帳單恰好出現在一組」「各組合計相加等於總收支」等不變量），`isCollected` 一併移入共用
- 簽約流程房源租金未帶入修正（2026-08-12）：`OnboardingMode.vue` 載入可選房源時讀 `r.rent`，但 `rooms` 文件的月租金欄位是 **`price`**（`RoomManagement` 表單以此建檔，模擬器實測三筆房源皆只有 `price`、無 `rent`），故選了房源租金恆為 0、押金也連帶算不出來。`TenantList` 用的是正確的 `r.price`，只有簽約流程寫錯。共用型別 `Room` 更是宣告了不存在的 `rent?` 卻沒有 `price`，等於在誤導後續開發。修法：新增 `src/utils/room.ts` 的 `roomMonthlyRent()` 作為唯一取值入口（依序嘗試 `price` → `rent`，以「正的有限數」為有效；新增房源時 `price` 預設 0 代表尚未設定而非租金為零，故不可用 `??` 判斷是否退回舊欄位），`OnboardingMode` 與 `TenantList` 兩處皆改走此函式；`Room` 型別補上 `price` 並將 `rent` 標為 `@deprecated`。測試 11 項
- 精靈模式合約地址未帶入修正（2026-08-12）：`OnboardingMode` 的 `contractPrefill` 只帶 tenant／roomNo／rentfee／startDate／duration，缺 `address`，故精靈模式簽出的合約地址欄位為空（獨立簽約頁的 `ContractForm.onRoomSelect` 有正確帶入，`ContractForm` 的 prefill 也接得住，只有精靈模式漏傳）。根因與租金同源：`availableRooms` 當初只撈 `{ name, rent }`。修法：`availableRooms` 補 `address`，新增 `selectedRoom` computed 供 `onRoomSelect` 與 `contractPrefill` 共用，並讓營運用的 `contracts` 文件一併存入 `address`
- 房東簽名加密保險箱（2026-08-12）：原本簽名以明文 dataURL 存於 `settings/{landlordId}.signatureImage`，且合約／押金收據頁只能提示「未設定，將留白（設定 → 我的簽名）」，無法當場簽。改動：
  - `src/utils/signatureVault.ts`：以 PIN 派生金鑰加密（WebCrypto PBKDF2-SHA256 210k 迭代 + AES-GCM），每次加密使用新的 salt／iv；PIN 錯誤或密文遭竄改皆由 GCM 驗證標籤攔下並統一轉為 `WrongPinError`。29 項測試
  - `src/composables/useSignatureVault.ts`：工作階段解鎖，明文存 `sessionStorage`（關分頁／登出即失效），提供 `lock()` 供交手機給租客前手動鎖回
  - `src/components/LandlordSignatureField.vue`：共用簽名欄位，可當場手寫；未設定過者簽完詢問「儲存我的簽名」，勾選才要求設 PIN，不勾則僅用於該份文件不入庫。已加密者顯示「解鎖簽名」按鈕
  - 套用於合約表單與押金收據表單；設定頁改為加密儲存並顯示「已加密儲存」狀態
  - **安全界線**：PIN 保護的是「簽名被再利用」（下載原圖、蓋到其他單據、資料庫外洩），**不是「被看見」** —— 租客簽署時該份文件上本來就會顯示房東簽名
- 解除房間綁定後無法直接刪除租客修正（2026-08-12）：`drawerTenant` 是開啟抽屜當下的淺複本（`{ ...tenant }`），`unbindRoom` 的註解「drawerTenant 會透過 onSnapshot 自動更新」與事實不符 —— 沒有任何程式碼在同步它。解除綁定後 Firestore 的 `room` 已清空、列表也更新，抽屜內卻仍是舊房號，`:disabled="!!drawerTenant?.room"` 與 `deleteTenant` 的早退判斷雙雙成立，必須關閉抽屜再開才刪得掉。修法：新增 `watch(tenants)` 以 id 對回最新資料同步 `drawerTenant`（置於其宣告之後，避免日後加 `immediate` 觸發 TDZ）
- 精靈租客可建立登入帳號（2026-08-12）：`createTenantAccount` 原本只有兩個呼叫點 —— `TenantList.saveTenant`（且限 `!isEditing`，即只在手動新增當下）與 Excel 匯入。精靈的 `saveProfile` 完全沒有呼叫，且租客清單沒有「為既有租客補建帳號」入口，導致精靈產生的租客**永遠無法登入**，唯一辦法是刪除重建（連帶失去合約、收據、點交紀錄）。諷刺的是精靈 `:441` 強制要求填證件號碼，那正是建帳號所需欄位。修法：(a) 精靈建檔新增租客時一併呼叫 `createTenantAccount`，失敗僅警告不阻斷上線流程；(b) 租客抽屜新增「建立租客登入帳號」按鈕，條件為 `!uid && phone && idNumber`，用於補救既有資料。憑證提示 Modal 抽為共用元件 `TenantCredentialModal.vue`，兩處共用
- 雙方入住點交（2026-08-23）：房東選項目 → **實體遞交裝置** → 租客逐項確認並拍照 → PIN 交還 → 房東二次確認與歧異協調 → 雙方簽名 → PDF。全螢幕獨立路由不掛 LandlordLayout（留著側邊選單等於讓租客一點就看到其他租客的身分證號與租金）；遞出前呼叫 `vault.lock()`，交還時以簽名 PIN 驗身分並同時解鎖簽名。品項優先沿用同一間房上次的點交（只帶骨架，狀況與照片重來）。取代舊的單頁 `MoveInInspectionModal`
- 雙方退租點交（2026-08-23）：以該租客已簽署的入住點交為基準帶入品項，每項顯示入住當時的狀況與照片；`MoveOutWizard` 改讀已簽署的退租點交，**狀況欄鎖定**（雙方簽過名的結論不該在結算畫面單方改掉），賠償比例依「入住→退租」的惡化程度預填（`suggestedRatio`：入住已有輕微、退租全損只賠 70%）後仍可逐項調整。未做雙方點交時保留舊的手動路徑並警示舉證力較弱
- 部分付款／前期欠款／預收餘額／繳費方式變更（2026-09-12，決策見 ADR-007）：規則集中於 `src/utils/financials/payments.ts`（`collectedOf`／`outstandingOf`／`allocatePayment`／`applyCredit`／`planRebills`）與 `utils/meter/billing.ts` 的涵蓋期間（`rentCoverage`／`shouldGenerateRent`）。帳務頁另開監聽撈所有未繳，頁首紅條提示前期欠款，依租客檢視掛上「前期欠」並可一起收款；收款改走 `ReceivePaymentModal`（可改金額、預覽由舊到新的扣款順序、溢繳轉預收）；「記一筆」選了租客可切「收到租客付款」直接沖銷欠款，打房號或姓名也會自動綁定租客，手動電費會依房號寫入所屬總表（`groupId`）；生成帳單的確認視窗列出前期欠款與預收餘額，摘要顯示「本期 − 預收沖抵 + 前期未繳 = 應繳」，並對「非月繳沒填起租日」「租約已到期」「未設租金」發出警告（原本這三種會安靜地不出帳）；已退租租客不再被出帳。租客清單繳費狀態改計所有月份的欠款，本月沒有帳單時顯示「本月未出帳」而非建檔時寫死的「繳費正常」；改繳費方式後由 `RebillRentModal` 詢問是否把未繳清的租金單改成新週期。其餘沿用剩餘金額的地方：Dashboard、租客端帳單與首頁、繳費通知單、退租結算、年度損益、電費盈虧、LINE（查帳單 Flex 卡片原本讀不存在的 `totalAmount`，金額恆為 0，一併修正）。測試 564 → 615 項
- 帳務管理版面重整（2026-09-13）：月度拆成「收款」與「分析」兩個子頁。**收款頁**＝一條摘要（本月已出帳／已收、待收含前期欠款、待確認）＋依租客清單＋出帳與通知動作；**分析頁**（`components/financials/MonthlyAnalysis.vue`）＝四個本月數字、類別明細（點一列跳回收款頁並套用該類別）、電費盈虧卡。解掉三個毛病：①類別卡與頁籤其實是同一個 `currentTab`，等於同一個篩選器有兩個 UI、還隔了兩個螢幕互相跳動 —— 改為 `statusFilter`（全部／待收／待確認）與 `categoryFilter` 兩個獨立條件，類別改用下拉；②「待收」同時出現在統計卡與頁籤 badge，電費金額又與電費盈虧卡各一份且尺度不同；③電費盈虧看的是台電帳期（跨兩個月），與「本月」並排容易誤讀，移到分析頁並加註期間
- 報修管理（查看/處理租客報修申請）
- 公告發布
- 合約管理（自訂範本、PDF 匯出、電子簽名、排程續約：續約後目前租期維持到期滿、新租期存 pendingRenewal 到期自動接續+通知租客+導向重簽；房東「標記不續約」註記；同一承租人租期重疊時簽署前提示並標記舊合約「已被取代」，合約記錄顯示待生效／生效中／已被取代／已到期；遠端簽約：傳一次性連結給租客簽名，房東核對簽名後生效）
- 收據管理（押金/保證書 PDF）
- 房東設定（LINE Bot 設定、個人資料）
- 訊息中心（LINE 訊息收發）
- 投資報酬計算機
- 大樓資訊
- 評價管理（隱藏/回覆）

### 租客系統
- Dashboard（帳單摘要、公告、報修狀態）
- 帳單查看與繳費記錄
- 公告瀏覽
- 報修申請（含圖片上傳）
- 聯絡房東
- 大樓資訊
- 入住點交查閱（唯讀，含協調紀錄、照片與雙方簽名，可自行列印 PDF）
- 我的資料（`/tenant/profile`）：租約資訊唯讀、自行維護顯示名稱／電話／聯絡 Email／緊急聯絡人、房東綁定與解除、變更登入密碼；入口在桌機側邊欄底部與手機頂列（底部 Tab 已滿 8 格）

### 管理員系統
- 待處理首頁、資料異常與快速搜尋；房東詳情與各業務全平台清單。
- 房東服務狀態、封存、恢復補帳與整戶刪除預覽／接續。
- 建物、房間、租客、登入帳號、帳單、收付款／預收、租約續退租及簽署合約管理。
- 平台求助、站內通知、獨立客服 Bot、操作稽核與功能維護開關。
- 資料庫測試工具與系統模擬器僅限本機。

### 公開功能
- 找房頁（可不登入瀏覽空置房間）
- 操作說明頁（`/guide`，依房東／租客／訪客／管理員分頁，流程總覽＋步驟＋示意圖）
- 房東 Profile 公開頁
- 評價系統

### LINE Bot
- 多房東架構（webhook URL 帶 ?lid={landlordId}）
- 租客頻道私聊可傳「垃圾車」後分享位置，依約百公尺精度的座標查附近道路或里別的清運點與表定班表。班表由台灣垃圾車地圖提供，目前涵蓋 9 個縣市。新北、臺中有近期 GPS 回報時附上對應車輛位置。其他地區或查詢失敗時提供環境部官方入口。座標不寫入租屋資料。`lineWebhook` 已於 2026-12-06 部署。
- 平台可在維護頁設定獨立的共用房東管理頻道，與租客頻道、平台客服頻道分開。設定後，房東從系統設定取得十分鐘有效的一次性綁定碼，原房東綁定須重做。租客沿用既有頻道與綁定。房東指令以伺服端綁定的房東 UID 查詢資料，簽約及費用提醒也改由共用管理頻道發送。
- 頻道分流程式已於 2026-12-06 部署至正式 Hosting 與 Cloud Functions。已驗證正式設定頁資產與租客 Webhook。房東 Webhook 等待平台完成新頻道設定，LINE 手機端尚未驗證。
- 租客綁定流程（綁定碼）
- 帳單查詢指令
- 房東推播帳單通知
- 房東回覆租客訊息
- 系統事件通知（帳單建立、公告）

### Cloud Functions
| 函式 | 說明 |
|------|------|
| `generatePdf` | 使用 Puppeteer 產生合約/收據 PDF，需 Auth Token；可選 `templateHtml`（重組時帶入凍結骨架，否則讀目前部署範本檔） |
| `getContractTemplate` | onRequest（需 Auth Token）：回傳目前部署的範本骨架 raw HTML + 版本，供前端簽署當下凍結進 `signed_contracts.templateHtml` |
| `lineWebhook` | LINE Bot webhook（多房東） |
| `sendLineReply` | Callable：房東回覆租客 LINE 訊息 |
| `sendLineBillNotifications` | Callable：推播帳單通知給租客 |
| `createTenantAccount` | Callable（房東/Admin）：以手機+身分證建立租客 Firebase Auth 帳號 |
| `resetTenantPassword` | Callable（房東/Admin）：重設租客登入密碼，房東僅限自己名下租客 |
| `getTenantAccountStatus` | Callable（房東/Admin）：讀 Auth `metadata.lastSignInTime` 判定帳號狀態；**不接受前端傳 uid** |
| `createContractSignLink` / `getContractForSigning` / `submitContractSignature` | Callable：遠端簽約。發連結限合約房東；後兩者免登入，需合約上的證件號碼相符，只回合約預覽欄位 |
| `createActivationLink` / `activateTenant` | Callable：一次性啟用連結（7 天、限用一次）與兌換（免登入，需證件號碼相符才發 custom token） |
| `setTenantAccountDisabled` | Callable（房東/Admin）：停用／恢復租客登入，資料全部保留 |
| `purgeData` | Callable（房東/Admin）：級聯刪除單一租客或所有 `isTest` 資料；preview 與 execute 共用同一段掃描 |
| `scheduledPurgeInspectionOriginals` | 定時（每日 04:10）：退租結清滿 2 年後刪除點交照片的高解析備查檔，縮圖永久保留。依 `tenants.moveOutSummary.moveOutDate` 判斷而非檔案年齡——Storage lifecycle 只認得建立時間，長租十年的入住照會在第二年就被誤刪 |
| `submitRenewalResponse` | Callable（租客）：回覆是否續租，同步 LINE 通知房東 |
| `notifyTenantRenewal` | Callable（房東）：一鍵續約後 LINE 通知租客新租期 |
| `lineWebhook`（房東指令） | webhook 內 `handleLandlordCommand`：房東本人（`lineUserId===ownerLineUserId`）可查租客/欠費/到期/電費/報修 |
| `notifyBillCreated` | Firestore 觸發：帳單建立時推播 LINE |
| `notifyAnnouncementCreated` | Firestore 觸發：公告建立時推播 |
| `scheduledReminderDaily` | 定時：每日繳費提醒 |
| `onReviewCreated` | Firestore 觸發：評價建立後處理 |
| `trackStorageOnUpload/Delete` | Storage 觸發：追蹤用量 |
| `budgetAlert` | PubSub：預算警告 |
| `dailyUsageCheck` | 定時：每日用量檢查 |

---

## 已知問題

- 手機 Google 登入（歷史 Bug，已解決）：須在 Google Cloud Console 手動加入 `web.app` 到已授權 JS 來源，詳見 DEV_GUIDE.md 第九節
- Cloudflare Tunnel URL 每次重啟後變更，需手動更新 LINE Console Webhook URL
- eslint 設定未宣告瀏覽器全域（`console`／`document`／`window`／`crypto`／`sessionStorage` 等一律報 `no-undef`），導致 lint 幾乎每個檔案都有錯誤、實質失去把關作用。修正方向：在 `eslint.config.js` 補上 browser globals
- ~~公共電費分攤有兩份獨立實作~~（2026-08-12 已解決，見「出帳規則統一」）
- `property_costs` → `bills` 為**單向同步**：若直接從帳務頁刪除自動落帳的支出，主檔仍顯示「已繳」。要清乾淨請用「稅費與保險」的「取消已繳」
- 公益出租人免稅額一律以 12 個月計；年度中途取得或失去資格時，試算金額會偏高
- 綜所稅試算未比較「43% 標準扣除 vs 列舉實額」，亦未含折舊與房貸利息等系統沒有的必要費用。房屋稅、地價稅、火險本身即為可列舉項目，列舉實額若高於 43% 改採列舉更有利
- 綜所稅「免稅額先扣、再扣 43%」的順序未經稅務專業確認，僅依常識推定（「免納所得稅」意謂該部分不計入所得）。報稅前建議向會計師或國稅局查證
- ~~部署後手機白畫面（`/` 被快取 1 小時 ＋ SPA rewrite 把缺失的 JS 回成 HTML）~~（2026-08-24 已解決，`firebase.json` 的 `hosting.headers` 改為廣泛規則在前、專屬規則覆蓋在後，見 BF-014）
- Storage bucket CORS（`cors.json`）對本專案**沒有作用**：前端一律用 `getDownloadURL()`，走的是 `firebasestorage.googleapis.com`，該端點無條件送 `ACAO: *`；bucket CORS 只管 `storage.googleapis.com` 原生端點。bucket 已於 2026-08-24 清空，`cors.json` 僅為歷史殘留（見 BF-013 更正）
- ~~租客可自行改寫 `users.landlordId`，等於能挑房東看 properties／meter_readings~~（2026-09-04 已解決：綁定改走 callable `bindLandlordByCode`／`unbindLandlord`，伺服端查驗邀請碼後代寫，規則同步鎖住租客自改 `landlordId`）
- `firebase deploy --only functions` 直接在終端機執行會撞 discovery 10 秒逾時；`dev.bat` 有設 `FUNCTIONS_DISCOVERY_TIMEOUT=120`，手動部署時需自行帶上（見 BF-011）
- 預收餘額（`tenants.credit`）在沖抵到帳單之前不計入月度／年度的「已收」：收入仍以帳單為單位，預繳的錢要等下期帳單生成、沖抵後才入帳
- LINE「帳單提醒」批次模式只通知本月有待收帳單的租客（訊息會附前期未繳）；只有前期欠款、本月沒帳單的租客不會收到，需用單一租客提醒

---

## 開發階段歷程

| 版本 | 說明 |
|------|------|
| Ver 1.5 | 修復 LINE Bot |
| Ver 1.6 | 暫行版 |
| Ver 2.0 | 修復 Google 登入 |
| Ver 2.4 | 再次修復 Google 登入問題 |
| 最新 | 設定與環境設定更新、Firestore 規則與 Storage 管理加強 |
| 2026-04-11 | UX 全面優化：忘記密碼、錯誤訊息友善化、問候語動態化、Onboarding 主色統一、帳務 header 整理、生成帳單確認 Modal、租客報修緊急程度與展開詳情、空狀態改善 |
| 2026-04-11 | 導覽架構優化：租客手機端改為底部 Tab Bar（含數字 badge）、房東 Sidebar 工具群組折疊 |
| 2026-04-11 | 租客帳單手機卡片佈局、用電記錄數據卡、繳費/刪除自訂確認 Modal、Dashboard 新增房源帶 query param 自動開啟 |
| 2026-04-11 | 租客帳號系統：手機+身分證登入、房東建立帳號、Gmail 綁定提示、Admin 重設密碼 |
| 2026-04-11 | 退租系統設計：MoveOutWizard（A）、續約提醒+回覆（D）、歷史租客（B）、打包下載（C）（實作中） |
| 2026-04-13 | 繳費驗證規劃：短期截圖上傳+房東確認，中長期串接綠界金流；bills 新增 waiting_confirmation 狀態；新增 payment_proofs collection（含 OCR/比對預留欄位）；預留 ecpayOrderId / paymentGateway 欄位 |
| 2026-04-11 | 新 Firestore collection：moveOutRecords（退租摘要永久保留） |
| 2026-04-11 | rooms 新增欄位：lastMeterReading、lastMeterReadingDate（退租時寫入，下個租客電費基準） |
| 2026-04-11 | contracts 新增欄位：renewalStatus（pending/confirmed/declined）、renewalNote、renewalRespondedAt |
| 2026-04-11 | tenants 新增欄位：isHistorical（bool）、moveOutSummary（object） |
| 2026-06-04 | 全站 web-design-guidelines 審查與修正（P0–P3）：ToastContainer 補 aria-live、10 個 Modal 補 role="dialog"、全站 RouterLink 替換導航按鈕、div/tr 互動元素語意化、confirm() 改 inline 確認、icon aria-hidden/aria-label 補齊、autocomplete 補齊、label for/id 綁定、focus-visible:ring 替換 outline-none、`…` 省略號統一、Intl.DateTimeFormat 替換硬編碼日期 |
| 2026-06-04 | auth/Identity.vue + auth/Onboarding.vue 全面重新設計（frontend-design skill）：Identity 採「業主証件」深黑 Editorial 風格雙卡片，Onboarding 採羊皮紙底色合約文件風格底線輸入欄 |
| 2026-06-05 | 繳費方式功能（paymentFrequency）：支援月繳/季繳/半年繳/年繳，入口於 TenantList Drawer 編輯、新增 Modal、Contract Step 1；帳單生成自動依週期跳月、金額乘倍數；Preview.vue 第三條條款反映頻率 |
| 2026-06-05 | Financials 帳單生成摘要：生成後顯示本次明細卡片（含各租客應收合計），切換月份自動隱藏 |
| 2026-06-05 | Financials 生成紀錄持久化：每次生成寫入 bill_generate_logs collection；按鈕顯示本月生成次數 badge；歷史 icon 可開 Modal 查看每次明細與各租客應收 |
| 2026-06-23 | 修正 TenantList 繳費狀態誤判：原 `refreshBillStatuses` 將 `dueDate < today` 判斷置於 `completed` 之前，導致已繳清帳單只要過截止日即被標逾期（全部租客誤顯示逾期）。改為先判斷 `completed`，與 Dashboard / Financials 一致 |
| 2026-06-23 | 統一收款日期欄位：所有收款路徑（Financials markPaid、TenantList markDrawerBillPaid）以 `paidAt` 為準；確認租客截圖時 `paidAt` 取租客 `paymentDate`。新增遲繳顯示（方案 A）：帳務頁已收款列與租客抽屜帳單，當 `(paidAt‖paymentDate) > dueDate` 顯示「遲繳 N 天」橘色標籤（純推算、未存欄位） |
| 2026-06-23 | 房東一鍵續約：TenantList 抽屜「一鍵續約」按鈕 + 確認 Modal（新起租日自動帶、續約年限、新到期日/租金可調）→ 更新 contracts/tenants 租期與租金、清除 renewalStatus、寫入 `previousEndDate`/`lastRenewedAt` → callable `notifyTenantRenewal` 推 LINE 通知租客 → 導向 Contract.vue（`?renew=contractId` 預填租客/房源/新租期/租金）完成重簽 |
| 2026-06-24 | LINE 房東查詢指令：維持「每房東一頻道（?lid=）」架構，webhook 加 `handleLandlordCommand`，房東本人發話（`lineUserId===config.ownerLineUserId`）走房東處理器。指令：`租客 <房號>`（綜合卡：繳費/到期/電表/報修）、`欠費`、`到期`(90天)、`電費 <房號>`、`報修`、`選單`。模擬器以 `LINE_OWNER_USER_ID` env 啟用 |
| 2026-06-24 | TenantList 手機表格優化：`<table>` 加 `min-w-[760px] whitespace-nowrap`，窄螢幕改水平捲動，欄位內容不再逐字斷行成直行 |
| 2026-06-24 | 同上手機表格優化套用至 Financials（交易明細表 `min-w-[880px]`）與 MeterReading（主抄表表 `min-w-[820px]`）|
| 2026-06-24 | 手機「直行」全站排查：所有資料表加 `min-w-[…] whitespace-nowrap`（Messages、RepairRequests、MeterReadingHistory×2、Announcements、InvestmentCalculator、admin TenantManagement/LandlordManagement）；tenant/Bills 表為 `hidden md:block`（手機用卡片）故略過 |
| 2026-06-27 | 合約範本凍結（真快照）：原本 `signed_contracts` 只凍資料，重組（`redownloadContract`→`generatePdf`）時法律條文骨架仍讀「目前部署」的 `functions/templates/contractTemplate.html`，骨架改版會讓舊約走樣。新增 callable `getContractTemplate` 回傳 raw 骨架+版本；簽署當下將整份骨架凍進 `signed_contracts.templateHtml`（+`templateVersion`，約 15KB）；`generatePdf` 改為優先用傳入的 `templateHtml`、否則 fallback 讀檔（向後相容舊約與其他範本類型）。為日後「搬手機本地重組」鋪路：快照自帶骨架，可零伺服器渲染 |
| 2026-06-27 | 續約改為「排程續約」：修正原本 confirmRenew 立即覆寫合約租期、導致舊租期未走完即消失的問題。改為新租期存入 `contracts.pendingRenewal`，目前租期維持顯示，到期後由前端惰性接續（TenantList 載入時）＋ `scheduledReminderDaily` 伺服端備援自動升為正式租期（皆冪等，gate 為「目前租期已走完且已到新起租日」）。Contract.vue `prefillFromRenewal` 改優先讀 `pendingRenewal`。新增房東「標記不續約」（`contracts.landlordRenewalDecision='not_renewing'`，可取消），抽屜顯示下一期與不續約紅標；contracts 新增欄位 `pendingRenewal`、`landlordRenewalDecision` |
| 2026-07-07 | TenantList 統計卡可點擊：在租人數/即將到期/逾期欠費三卡改為按鈕，點擊開啟 `TenantStatModal`（新元件 `components/tenants/`），列出該條件租客（到期卡顯示剩餘天數與已續約標記），點租客直接開抽屜；`stats` 重構為由 `statTenants` computed 派生，到期判斷統一走 `isExpiringSoon` |
| 2026-07-07 | TenantList 合約到期顯示優化：「即將到期」badge 改顯示剩餘天數（`剩餘N日`）；已排程續約（`pendingRenewal`）時 badge 轉綠並標「（已續約）」，租期欄多顯示一行綠色「續: 新租期起迄」；抽屜到期 badge 同步此邏輯 |
| 2026-07-07 | Dashboard 帳務概況卡可點擊：未繳費/已繳費/逾期欠費三卡改為按鈕，點擊開啟 `BillStatusModal`（新元件），依租客分組顯示該條件下帳單明細與小計，底部連往帳務管理；明細於 fetchDashboardData 掃 bills 時一併收集，無額外查詢 |
| 2026-08-14 | 修正 Dashboard 帳務概況 `BillStatusModal` 全部顯示「未知租客」：`bills` 文件實際不存 `tenantName`/`roomName`/`month`（只有 `target`、`relatedTenantDocId`、`tenantId`、`date`），Dashboard 直讀 `data.tenantName` 必為 undefined，且分組鍵 `tenantId ‖ tenantName` 讓所有無 uid 的手動租客帳單併成同一組。改為以已抓取的 `tenantsSnap` 建 docId／uid 對照表反查姓名房號（fallback 拆 `target`），分組鍵改 `relatedTenantDocId ‖ tenantId ‖ target`，`month` 由 `date` 前七碼推導；`unpaidTenantCount` 同步改用新分組鍵，不再漏算無 uid 租客 |
| 2026-06-24 | 真正根因修正：手機「直行」其實出自統計卡而非表格——MeterReading「統一抄表日」卡用 `flex justify-between` 把中文字與 date input 並排，手機卡片過窄將中文擠成一字一行。改為 `flex-col sm:flex-row` 手機堆疊 + 文字容器 `min-w-0` + 標籤 `whitespace-nowrap` |
| 2026-08-21 | MeterReadingHistory 月份篩選改以「計費月份」歸月：原本用 `createdAt`（建立日期）切月，補登／匯入的歷史抄表全落在匯入當天，選任何過去月份都查無資料、也看不到個別房間度數。新增 `monthOf()` 取 `periodEnd.slice(0,7)`（缺 `periodEnd` 的舊資料才退回 `createdAt`），下拉選單與篩選共用，格式與「缺漏追蹤」分頁一致（`YYYY-MM`）|
| 2026-08-21 | Financials「依租客」檢視手機版修正：分組列與展開明細列原為固定寬度單列（`w-24`／`w-32`／收款鈕），且該區塊無水平捲動（外層 `overflow-visible`），手機上租客姓名被壓到看不見、右側收款鈕被擠出螢幕又無法左右滑。改為 `flex-wrap`：手機時金額／狀態／收款鈕整組 `w-full` 換到第二行靠右，姓名獨佔第一行；`sm:` 以上維持原本單列固定寬度版面 |
| 2026-08-21 | 修正 `firebase deploy --only functions` 偶發失敗 `Cannot determine backend specification. Timeout after 10000`：非程式碼問題，而是 firebase-tools 對 functions discovery 寫死 10 秒逾時，在 Windows 冷啟動＋Defender 掃描（緊接 `npm run build` 之後）下不夠用。dev.bat 開頭加 `set FUNCTIONS_DISCOVERY_TIMEOUT=120`（單位秒，僅為上限不影響正常速度），詳見 BF-011 |
| 2026-08-21 | 修正電費盈虧分析漏掉已登錄的台電帳單：原本收入側取「檢視月份＋前一月」兩個月，支出側卻只認 `taipowerBills.find(b => b.month === 當月)`。台電為雙月結算、迄月固定落在單月或雙月，因此在非迄月的那個月檢視時，卡片標題已寫出區間（如 `2026-07 ~ 2026-08`）、收入也照該區間算了，登錄在 07 迄月的帳單卻找不到，右下角恆顯示「等待帳單」。改為**錨定台電帳單迄月**：取「迄月 ≤ 檢視月份」中最近一張，區間＝（迄月-1 ~ 迄月），收入側照同一區間統計，非當月時 periodStr 標註「（最近一期）」。同一期從迄月或次月檢視得到相同數字，不會提前計入下一期電費、也不會把同一個月結算兩次；尚無帳單時退回檢視月份維持原「等待帳單」行為 |
| 2026-08-21 | **稅務／保險整併 階段 0**：修正電費盈虧的「建物盲」。`taipower_bills.groupId` 欄位早已存在（`meter/groups.ts` 的 `applyMasterBills` 會用），但 `TaipowerModal` 沒有選棟欄位、`saveTaipowerBill` 也沒寫入，於是多棟房東看到的是「甲棟的台電帳單 vs 全棟的電費收入」。改動：Modal 多棟時顯示總表選擇器；`saveTaipowerBill` 雙寫皆帶 `groupId`（描述加註棟名）；生成帳單時電費寫 `roomGroupId(reading.roomId)`、公共電費寫 `pm.groupId`；卡片改為逐總表各一張。規則抽至 `src/utils/financials/electricity.ts`（23 項測試），涵蓋錨定迄月、逐棟結算、舊資料經 `租客→房號→subGroupId→總表` 回溯、單一總表時無 groupId 視為屬於它、無總表時單卡、groupId 指向已刪總表時退回而非消失 |
| 2026-08-22 | **稅務／保險整併 階段 1**：新增 `properties`（建物）實體。房屋稅按稅籍、地價稅按地號、火險按標的物、公益出租人按門牌 —— 這些的歸屬單位系統原本都不存在（只有 `rooms` 平表）。新增 `properties` collection＋`rooms.propertyId`（一層反查，「哪一棟賺多少」才算得出來），與 `meter_groups` 刻意保持獨立維度（台電按電號寄帳單，一棟可能兩個電號、公共電表可能跨棟）。房源管理加「建物」分頁：建物 CRUD（地址／稅籍／多筆地號／火險保單／公益出租人逐年度分稅目核定）、房間指派、未指派房間清單與計數 badge。遷移採「從 meter_groups 自動種子」：每個總表建一筆建物，房間經 `subGroupId → groupId` 回填；以 `seededFromGroupId` 保證冪等，已手動指派過的房間不覆寫。決策邏輯抽為 `planRoomAssignments` 純函式（8 項測試）。**順帶修正** `RoomManagement.vue` 的 `subGroupOptions` 原本只讀 `groups[0]` 的子群組，多棟房東的非第一棟房間根本選不到自己的子群組（電費與建物歸屬都會跟著錯）；改為列出全部總表並在多棟時冠上總表名稱 |
| 2026-08-22 | **稅務／保險整併 階段 2**：新增 `property_costs`（建物年度費用主檔）與「稅費與保險」登錄介面（帳務管理「更多」→ 開 `PropertyCostsModal`，列表與表單同一個 Modal 內切換，避免巢狀彈窗）。**雙寫時機定在「標記已繳」**：`stats.expense` 不看狀態、月內全算，未繳的稅單若先落帳會讓當月支出提前虛增，故 `bills` 只承載真正現金流；標記已繳時依 allocations **一棟一筆**落帳（分棟損益才算得出來），取消已繳或刪除費用時一併回收 `billIds`，編輯已繳費用會重新落帳讓 bills 跟上。期間預設由種類推導（房屋稅 前一年7/1~當年6/30、5/31 截止；地價稅 曆年制、11/30 截止；火災險依保單起訖，**僅單棟有保單時才自動帶入**，多棟時留白以免安靜產生錯誤期間）。跨棟稅單以手動金額分攤＋加總校驗，附「平均分攤」（餘數給第一棟，加總分毫不差）。憑證上傳走 storage 既有 catch-all 規則。規則抽為 `src/utils/financials/propertyCosts.ts`（22 項測試，含分攤加總不變量）；`expenseCategories` 與 `categoryBadge` 補三個新類別 |
| 2026-08-22 | **稅務／保險整併 階段 3a**：帳務管理加「年度」分頁（`AnnualSummary.vue`）。年度 × 棟別的收支明細、各棟損益比較，以及公益出租人免稅額與綜所稅試算。年度帳單**另發查詢**（`landlordId` + `date` 範圍，沿用既有 `(landlordId, date ASC)` 索引），不沿用月度那份 `limit(200)` 的即時監聽以免整年被截斷。歸棟優先取 `bills.propertyId`（階段 2 落帳時寫入），租金與電費等既有帳單退回 `relatedTenantDocId → 房號 → rooms.propertyId` 回溯，斷鏈者集中於「未指定建物」不被吞掉。淨利採實收減實付（待收另列），與月度統計口徑一致。稅務試算依先前確認的順序**免稅額先扣、餘額再扣 43%**；免稅額以「屋」為單位、每屋每月 15,000 且不超過該屋實際租金收入。電費是否計入租賃收入設為可切換（代收代付 vs 定額收取），預設不計入。規則抽為 `incomeTax.ts`（18 項測試）與 `annualSummary.ts`（15 項測試，含各棟相加等於總計的不變量）。順帶把 `InvestmentCalculator` 的稅率表與 `progressiveTax`／`getMarginalRate` 改為 import `incomeTax.ts`，避免兩份會走鐘的稅率表（行為不變） |
| 2026-08-22 | **稅務／保險整併 階段 3b**：稅費與火險提醒。規則抽為 `src/utils/financials/reminders.ts`（20 項測試）：①開徵期到了但該年度尚未登錄稅單（房屋稅 5 月、地價稅 11 月，開徵前 7 天起至月底）②已登錄未繳，期限 14 天內（剩 3 天內升為最高等級）③逾期 ④火險保單迄日前 30 天（剩 7 天內升級）⑤火險已過期。Dashboard 新增 `TaxReminderCard`（跨滿版置頂，有 danger 時轉紅），載入獨立於主流程、失敗只是少一張卡。LINE 走既有 `scheduledReminderDaily`，新增房東端推播（`line_configs.ownerLineUserId`）：**只在里程碑日推**（稅費 14/7/3/1/0 天前，火險 30/14/7/1/0 天前），逾期每 7 天一次且**最多兩個月**——每日排程若逐日推，一個 14 天的窗會連轟 14 次、逾期更會無限期推下去。以腳本模擬 400 天驗證：單張稅單共 13 次（5 次到期 + 8 次逾期）、火險 5 次 |
| 2026-08-22 | **稅務／保險整併 階段 3c（完結）**：租金補貼追蹤與公益出租人資格落差提示。`tenants.rentSubsidy` 新欄位，UI 抽為 `components/tenants/RentSubsidyFields.vue` 供桌機與抽屜兩份表單共用（TenantList 有兩套重複表單，直接內嵌會變成第三份重複標記）。`reminders.ts` 擴充三種規則：①補貼到期前 30 天（剩 7 天內升級）②有補貼中租客但該門牌未登錄當年度核定 → 提示可申請 ③已登錄核定但無補貼中租客 → 提示資格待確認。落差判斷逐棟獨立、租客經房號歸戶，房號未歸建物者不誤判；**完全沒有租客資料時不做落差判斷**以免誤報。LINE 補上補貼到期推播（30/14/7/1/0 天前）；資格落差屬常態狀態不推播，只在 Dashboard 顯示。測試 34 項 |
| 2026-08-23 | **租客帳號管理 階段 A**：租客列表顯示登入帳號狀態。登入紀錄只有 Firebase Auth 有（前端拿不到），新增 callable `getTenantAccountStatus` 以 Admin SDK 讀 `metadata.lastSignInTime`——**刻意不接受前端傳 uid**，由伺服端自撈呼叫者名下租客，否則可塞任意 uid 探測他人帳號。因為讀的是 Auth 本身，既有帳號的歷史狀態可直接追溯，不必等下次登入。狀態判定抽為 `src/utils/tenantAccount.ts`（11 項測試）：未建立／已建立未登入／已啟用（帶最後登入日）／已停用／**帳號已不存在**（`tenants.uid` 指向已刪除 Auth 帳號的孤兒）／查詢中——「尚未查回」與「查回但查無此 uid」必須分得出來，否則會謊報成沒帳號。LINE 綁定為獨立維度，以小圖示另標。列表上方新增帳號概況條與「重新查詢」。**順帶修正**：原「已綁定帳號」標籤判斷 `tenant.isOnlineUser`，而該旗標只有來自 `users` collection 的租客才有，房東手動建立、之後補建帳號的租客 `uid` 有值卻永遠不顯示 |
| 2026-08-23 | **雙方入住點交**（六段）：原本 `MoveInInspectionModal` 是房東單方勾選的單頁表單，改為房東→租客→房東→雙簽的四階段流程。①**同機遞交**而非租客自己的手機——「還給房東二次確認」語意上就是實體交還，也免掉租客身分驗證與跨裝置同步。②**項目分物品與屋況兩類**：物品帶單價供退租計賠，屋況（牆面／地板／門窗／衛浴…）只記狀況與照片，實務上「入住前就有的壁癌」正是退租最常爭的。③**歧異不是覆蓋**：房東標記不同意並記下自己的主張，協調後選最終狀況（可以是雙方都沒主張過的第三個結果，現場常談成「那算輕微就好」），三個值全部留底並在 PDF 獨立成區置頂——這份文件的價值在於「哪幾項談過、結論是什麼」。只要還有未解決歧異就進不了簽名。④**照片**：一張產兩份（縮圖 1600px/JPEG85 給畫面與 PDF、高解析 2560px/JPEG92 備查），不存相機直出原檔（新手機一張可到 8MB，體積隨機型失控）；壓縮完先落地 IndexedDB，畫面用本地預覽照常往下走，網路回來再補傳——地下室或還沒牽網路的現場不該把租客卡在某一頁。嚴重瑕疵沒照片翻不到下一頁；照片沒傳完也簽不了名（簽名等於封存，證據不能只在平板裡）。⑤解碼走 `createImageBitmap({imageOrientation:'from-image'})`，否則手機直拍會躺著。⑥完成以單一 batch 寫簽名並回寫 `tenants.moveInInspection` 摘要，不會出現「簽完了但退租看不到」的半套狀態 |
| 2026-08-23 | **租客帳號管理 階段 B/C/D**：①**一次性啟用連結**——`createActivationLink`（7 天、限用一次、產生時作廢該租客舊連結）＋ `activateTenant`（免登入；只帶 code 時僅回姓名供稱呼，帶證件號碼且相符才發 custom token）。連結不含帳密：連結證明「房東發的」、證件號碼證明「本人」，外洩也進不去；custom token 登入自然繞過身分選擇頁。新增 `/activate/:code` 公開路由與 `/tenant/welcome` 引導頁（設密碼可跳過、LINE 綁定自動產碼並附加好友連結；刻意不掛 TenantLayout，有側邊選單租客會直接點走）。②**帳號管理**——`resetTenantPassword` 開放房東並**補上租戶隔離驗證**（原本只驗 `role===admin`、完全沒驗目標是否屬於呼叫者，開放給房東等於任一房東可重設任何人密碼）；新增 `setTenantAccountDisabled`（退租用停用，資料全保留）。③**級聯刪除／測試資料**——`purgeData({mode, scope})` preview 與 execute 共用同一段掃描，預覽數字才等於實際刪除量；掃 bills／contracts／signed_contracts／repair_requests／messages／payment_proofs／reviews／meter_readings／tenant_activations／line_bindings／users 與 Auth 帳號。`isTest` 只標建物／房間／租客三個根實體，衍生資料靠關聯反查（否則帳單生成有多處寫入點，漏一處就有清不掉的殘骸）。刪除需打字確認。**順帶修正** `createTenantAccount` 未寫入 `landlordId`，導致從租客列表補建帳號的租客在引導頁抓不到房東 LINE Bot |
| 2026-08-23 | **租客可見性與列印圖片修復**：①**租客端「我的合約」永遠空白** —— `signed_contracts.tenantUid` 兩條建立路徑（獨立簽約頁 `newPrefill`、上線精靈 `contractPrefill`）都沒帶租客 UID，`ContractForm` 的租客下拉也只抄姓名／證號／電話，於是每份電子合約都存成 `tenantUid: null`，而租客端以 `where(tenantUid == uid)` 查詢、Firestore 規則的電子確認也要求 `tenantUid` 相符（紙本上傳路徑有帶，故只有紙本看得到）。三處補上 UID；既有舊約由房東端「合約→歷史」載入時依證件號碼比對租客檔案自動補寫（`backfillTenantUid`，房東對自己的合約有寫入權，租客端無法自救）。②**平板列印點交單看不到瑕疵存證照片** —— `printHtmlPdf` 的就緒判斷只等 `load` 與字型，安全網 4 秒到就強制送印，Storage 上的遠端照片來不及進版面。改為送印前先把跨來源圖片抓成 data URL（抓不到維持原網址）、再逐張等 `img.complete`，安全網放寬到 15 秒。③**帳單詳情下載圖片不含匯款截圖** —— 原本以 `data-capture-skip` 主動排除（跨來源圖內嵌失敗會讓整張擷取失敗）；改為 `captureElementPng` 內部先行內嵌，單張失敗才就地標記排除，截圖因此正常入鏡。④租客報修 Modal 在平板下半部被裁 —— Modal 與底部 Tab Bar 同為 `z-50` 且在其之後繪製，改 `Teleport` 到 body、`z-[100]`，並改成 header／可捲動內容／固定底部按鈕的三段式（`max-h-[92dvh]`）。⑤房東端未讀訊息提醒改為 FB 式紅色角標（圖示右上角數字），手機版漢堡鈕同步顯示未讀數 |
| 2026-08-23 | **大樓資訊重做**：①**租客端根本看不到房東存的圖** —— 租客端是照舊結構寫的，`mapImageUrl` 讀成 `customImageUrl`（自訂底圖永遠不顯示）、用 `mapType` 當 key 去查模板（一律 fallback 成空白圖）、設施讀 `description` 而房東存的是 `location`／`rules`（規範只剩名稱）；兩邊的模板 SVG 還是各畫各的（480×300 vs 800×500，房間配置不同），標記位置對不上房間。抽出 `utils/buildingMap.ts` 共用型別／標記設定／模板與 `normalizeBuildingInfo()`（吸收舊欄位名），兩端一律走同一份。②**一棟一張圖**：`buildingInfo` 改存 `properties/{id}`，房東端加建物切換器，租客端經「租客→房號→rooms.propertyId」找自己那棟；尚未建立建物或該棟未設定時退回 `users/{uid}.buildingInfo`，舊資料在首次進入該棟時以草稿帶入、儲存才落地。`firestore.rules` 的 properties 補上租客讀取（比照 meter_readings 以 `users.landlordId` 限範圍）。③**放標記改成點選即放**：解鎖後左鍵點地圖就地跳出圖示選單（六類＋家電子選單），選了就放上去、名稱自動帶入（滅火器→「滅火器」、洗衣機→「洗衣機」），不再先填表單；備註改為之後點該標記再補。④標記可**拖曳**（pointer events，平板可用）與**方向鍵微調**（Shift 為 4 倍步進），新增**鎖定按鈕**（預設鎖定）避免瀏覽時誤觸。⑤繪圖工具收進「進階」摺疊區；「設施規範」分頁移除，改由「有備註的標記」在租客端自動彙整成設施說明，舊資料提供一鍵轉為地圖標記 |
| 2026-08-23 | **功能維護開關**：新增 `system_config/features`（全員可讀、僅 admin 可寫），以 `{role}.{featureId}` 記錄停用中的功能。`utils/featureFlags.ts` 定義功能清單與「路由→功能」索引，`stores/featureFlags.ts` 以 onSnapshot 即時同步並**一律 fail-open**（文件不存在／讀取失敗／尚未回來都視為全部開放，首次導航最多等 3 秒），避免這份設定自己壞掉反而把整站鎖死。房東／租客側邊選單與底部 Tab 自動隱藏維修中的項目，路由守衛擋下直接輸入網址者並導向統一的「功能維修中」頁（掛在各自 layout 下，選單仍在，租客另給「聯繫房東」出口）。管理員端新增「功能開關」頁逐項切換。儀表板與系統設定刻意不列入開關——那是登入後的落點，關掉會讓人一進站就卡在維修頁 |
| 2026-08-24 | **LINE Bot 查帳單體驗**：①**快捷選項（Quick Reply）** —— 每則 bot 回覆下方掛一排按鈕（帳單／電費／合約／公告／報修／選單），租客不必記指令也不必打字。實作是把 `client` 包一層 `quickReplyClient()`，既有二三十處 `replyMessage` 全部自動帶上，不必逐處改也不會漏。房東指令同樣附上（欠費／到期／報修／選單）。②**帳單改用 Flex 卡片** —— 原本是一整段純文字，改為金額大字置頂、逐筆列出到期日與逾期紅標，底部直接給「前往繳費／上傳截圖」按鈕導向租客帳單頁，不必看完文字再自己找路。③**圖文選單（Rich Menu）** —— 新增 callable `setupLineRichMenu`／`removeLineRichMenu`：底圖用既有的 puppeteer/chromium 截圖產生（不必再加影像相依），建立選單、上傳圖片、設為預設，並刪除上一份避免在 LINE 後台堆垃圾；設定失敗時回頭刪掉沒有底圖的空選單。六格按鈕前五格用 message action 送出既有關鍵字（沿用 `handleCommand`，不另開 postback 分支），第六格 uri 導向網站。房東於「系統設定 → LINE Bot 整合設定 → 圖文選單」看預覽並一鍵建立 |
| 2026-09-04 | **租客證件號碼可編輯 ＋ 簽名板手機版修正**：①**改不了租客身分證字號** —— 帶證件號碼欄位的只有「新增租客」彈窗（`showModal` 僅由 `openNewTenantModal` 開啟），實際編輯走的是抽屜內的另一份表單，該表單從姓名一路到備註都有、就是沒有這一欄，於是建檔時填錯就再也改不回來；重簽合約也沒用，`ContractForm` 的證件號碼只寫進 `signed_contracts`，不會回寫 `tenants.idNumber`。抽屜編輯表單補上該欄位（沿用彈窗的大寫轉換），並註明改號碼後 Auth 密碼不會跟著變，需按「重設密碼為證件號碼」同步。②**簽名板在手機沒滿版、確認鈕被推出畫面** —— 見 BF-015。③**產生啟用連結後看不到憑證 Modal** —— 憑證 Modal 是 `z-[110]`、租客抽屜是 `z-[150]`，Modal 被壓在抽屜底下，手機抽屜滿版等於完全看不到；改為 `createdCredential` 一有值就收起抽屜（單一 watch 涵蓋補建帳號與重發連結兩條路徑）|
| 2026-09-04 | **租客「我的資料」頁**：租客端原本完全沒有個人資料頁——路由只有 8 個、`tenants` 規則也只允許房東與 admin 寫入，唯一能自己動的是一次性的 `/tenant/welcome`（設密碼＋綁 LINE），用完沒有入口回得去。新增 `views/tenant/Profile.vue`：①租約資訊（姓名／證件號碼遮罩／房號／租期）唯讀，明說由房東維護、有誤請走「聯繫房東」；②可自行修改聯絡 Email 與緊急聯絡人，`firestore.rules` 的 tenants 放行租客本人但以 `affectedKeys().hasOnly([email, emergencyContact, updatedAt])` 鎖死白名單，姓名／證件號碼／房號／租金／租期一概不可自改；③變更密碼**先 reauthenticate 再 updatePassword**——直接改只在剛登入時有效，租客多半開著 PWA 好幾天才想到要改，會撞 `auth/requires-recent-login`，事後才要密碼等於白填一輪表單；④Gmail／LINE 綁定已存在於「聯繫房東」頁，不重複實作，只顯示狀態並導過去。⑤**收掉儀表板的「編輯個人資料」Modal**（問候語旁的小鉛筆）：它改的是 `users.name`／`users.phone`，而房東列表讀的是 `tenants`，租客改完房東完全看不到，且與新頁面重複。Modal 內的顯示名稱／電話／房東綁定三項能力**先搬到新頁面才刪**——綁定的邀請碼輸入改為頁內欄位，取代原本的 `prompt()`（會凍住整個分頁，慣例也禁用）。儀表板「未綁定」卡片與「聯繫房東」頁的「前往儀表板綁定」一併改指向新頁。**順帶修正權限漏洞**：`users` 原本是一條不限欄位的 `allow write: if request.auth.uid == userId`，任何租客在 console 對自己的文件寫一次 `role: "landlord"` 就能升級成房東，路由守衛與 `isLandlord()` 全部形同虛設；改為拆開 create／update，update 要求 `role` 與原值相同（create 仍放行本人帶 role，Onboarding 正是使用者自己選身分首次建檔）。`landlordId` 刻意不鎖——租客在儀表板自行綁定／解除房東寫的就是該欄位，鎖了會把這個功能一起關掉|
| 2026-09-04 | **房東綁定改由伺服端查驗**：`users.landlordId` 原本由租客前端直接 `updateDoc`，邀請碼只在前端比對、規則不驗，任何租客改一行就能把自己掛到任意房東名下——而 `properties`／`meter_readings` 等規則正是以 `users.landlordId` 判斷「這位租客屬於誰」來放行讀取，等於能挑房東的資料看。新增 callable `bindLandlordByCode`（查 `landlordCode` + `role==landlord`，找不到回 not-found）與 `unbindLandlord`，兩者共用 `assertTenantCaller` 驗證呼叫者確為租客本人，再以 Admin SDK 代寫；`firestore.rules` 的 users update 隨之補上 `landlordId` 不可自改。租客仍可自改 `name`／`phone`（不影響授權），房東寫租客的 `landlordId` 走既有 `isLandlord()` 分支不受影響 |
| 2026-09-12 | **部分付款、前期欠款、預收餘額、繳費方式變更**（ADR-007）：`bills` 加 `paidAmount`／`payments[]`／`coverFrom`／`coverTo`，`tenants` 加 `credit`／`creditLog[]`；收款由最舊的開始沖銷，溢繳轉預收並於生成帳單時自動沖抵。**順帶修正**：①租客清單「繳費正常」其實只是建檔時寫死的預設值，本月沒有任何帳單的租客（如 501）一律顯示成已繳，改為「本月未出帳」；②「記一筆」新增一律存成「待收款」，收到的錢反而變成一筆新欠款；③手動新增的電費沒有 `groupId`，電費盈虧把它歸到「未分組電表」；④非月繳沒填起租日、租約到期、租金為 0 時生成帳單會安靜跳過，改為警告；⑤已退租租客的 `leaseEnd` 被清空後會通過在租篩選；⑥LINE 查帳單 Flex 卡片讀 `totalAmount`（不存在）金額恆為 0 |
| 2026-09-13 | **帳務管理版面重整**：月度拆為「收款」「分析」兩個子頁，第一畫面只留收款要用的東西（摘要條＋依租客清單），四張統計卡、類別明細與電費盈虧移到分析頁；狀態與類別篩選拆成兩個獨立條件，移除與頁籤重複的類別卡 |
| 2026-09-13 | **房源租約一致性＋簽署合約唯一生效**：房源管理改以唯一有效 `contracts` 判定租期，多份有效合約顯示「資料待確認」；追出 `TenantList.saveTenant` 在租客綁帳號後以 `tenantId` 查不到舊合約而重複建約（401／403／504／test），修正查詢並校正正式資料。`signed_contracts` 新增 `supersededBy`，簽署／上傳紙本前檢查同一承租人租期重疊並提示取代，狀態統一為待生效／生效中／已被取代／已到期（房東與租客端共用） |
| 2026-09-14 | **房源列表檢視＋操作說明頁**：房源管理可切換卡片／列表（記住選擇），列表點列展開照片、點縮圖開燈箱；新增公開 `/guide` 操作說明頁，依四種角色分頁，含流程總覽、逐步說明、提示與 23 張 Tailwind 繪製的示意圖，各角色選單加入口 |
| 2026-09-14 | **電費盈虧「未分組電表」排除**：多總表時無 `groupId` 的舊資料不臆測歸屬，任一月份有一筆就會出現未分組卡片。修 `BillTransactionModal`：編輯舊帳單時對象未改動卻未綁租客者，開啟時即依 target 比對補綁（原本「對象未改動就保留綁定」連帶保留了「未綁定」）。正式資料校正：台電 2026-04 補基隆總表；刪除 8/20 無總表無度數的重複 2026-08 帳單；9/13 誤登為 2026-09 的台電帳單改回 2026-08（台電帳單視窗月份預設為當下檢視月份）；789 手動電費綁定 401 並改日期為 2026-06-12。回讀確認所有台電帳單與電費帳單皆可歸棟。另修 `buildElectricityStatsList` 錨定規則：原為「迄月 ≤ 檢視月份中最近一張」且無上限，漏登一期（如缺 2026-06 帳單）會讓 6、7 月一路顯示 4 月那期；改為只沿用迄月為檢視月份或前一個月的帳單（雙月帳期的次月），更早則以檢視月份為本期並顯示等待帳單 |
| 2026-09-14 | **台電帳單雙寫同步**：登錄台電帳單會寫 `taipower_bills`（電費盈虧）與 `bills` 台電支出（交易清單），兩者原本互不相認，從帳務管理刪除支出只刪 `bills`，`taipower_bills` 變成前端看不到、卻仍參與結算的孤兒（例：選錯棟的桃園 2026-02 帳單）。改為同批寫入並互存 `expenseBillId`／`taipowerBillId`；刪除支出一併刪台電帳單，編輯支出金額／日期同步台電帳單的金額／月份。舊資料以 `utils/financials/taipowerLink.ts` 依「月份＋金額＋總表」比對，恰好一筆才算（同月同額可能分屬兩棟）。編輯台電支出時（多總表才顯示）可改「所屬總表」，對應台電帳單的 `groupId` 同批更新，說明文字的「（總表名）」一併換成新棟名 |
| 2026-09-14 | **房東系統設定分頁化**：原本單頁堆疊九個區塊，右上「儲存變更」只存部分欄位、其餘區塊各有儲存鈕，看不出哪顆存哪裡。改為四個分頁（`?tab=` 記在網址）：帳戶（基本資料、帳號安全）／收款與帳單（收款帳戶、帳單週期）／LINE（Bot 整合與圖文選單在前，個人通知綁定在後——需先有 Bot 才能綁）／簽名與點交（簽名印章、物品主檔、屋況檢查項）。帳戶與收款分頁各自儲存，未儲存時分頁標籤顯示黃點並提示。順帶：「重設密碼」原為無作用按鈕，改為寄送重設信（僅 Email/密碼帳號，Google 登入顯示說明，模擬房東時隱藏）；移除全系統無人讀取的「接收 Email 通知」；`users.settings` 改以欄位路徑更新，不再整包覆蓋。操作說明頁同步更新 |
| 2026-09-16 | **遠端簽約＋建物支出**：電子合約可傳一次性簽署連結給租客（證件號碼驗證、7 天、送出即失效），租客簽名後通知房東（側邊欄待核對數＋LINE），房東核對簽名後才生效，可退回重簽或取消；簽署中的合約不生效也不取代舊約。帳務「記一筆」支出可指定所屬建物（`bills.propertyId`），年度損益歸到該棟 |
| 2026-09-16 | **合約範本改版（復興路版本）**：依 Word 復興路版本重寫合約範本（版本 2），附件重新編號為四份；附件內容改為依建物設定（房源管理 → 建物 → 合約附件設定，可套用復興路版本）並於簽署時凍結；新增出租人／承租人地址與保證人欄位；合約填值集中為 `buildContractPayload`；預覽改為直接渲染範本並移除重複的點擊簽名入口 |
| 2026-09-16 | **Logo 改版**：配合金黑配色重新設計。標誌為金色屋頂線＋房屋、中央鏤空鑰匙孔（單色 evenodd，側欄 `brightness-0 invert` 轉白仍完整；舊版白色勾勾轉白後會消失）；「租賃管家」改 Noto Serif TC 粗體並轉外框（不依賴系統字型），副標金色。畫布改 288×100 去掉右側空白，各處 `h-* w-auto` 不需調整。新增 `public/favicon.svg`（墨黑圓角底）、`apple-touch-icon.png`，補上 manifest 早已引用卻不存在的 `pwa-192x192.png`／`pwa-512x512.png`（maskable），主題色由舊藍 `#2563EB` 改墨黑 `#141210` |
| 2026-09-17 | **多房東階段一：以建物為主建立房源**：新增建物同時建立電表總表；建物兩步驟精靈與批量建立房間（樓層×間數、房號規則與前綴、可編輯預覽）；單間表單改選建物＋樓層並可原地新增；房號同房東唯一；照片改為公開刊登才必填並移除 Unsplash 假封面。水費（階段二）尚未實作 |
| 2026-09-17 | **多房東階段二：水費**：建物水費設定（房東負擔／固定月費／台水帳單均攤／租客自繳，每房或每人）、房間獨立水號覆寫、租客居住人數；固定月費隨租金出帳；台水帳單登錄後依居住天數分攤開單（`water_bills`）；合約水費條文依設定產生並凍結；帳務新增水費類別與水費盈虧，年度損益代收代付開關納入水費 |
