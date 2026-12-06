// functions/index.js
const { onRequest, onCall: rawOnCall, HttpsError } = require("firebase-functions/v2/https");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onObjectFinalized, onObjectDeleted } = require("firebase-functions/v2/storage");
const { onMessagePublished } = require("firebase-functions/v2/pubsub");
const logger = require("firebase-functions/logger");
const puppeteer = require("puppeteer-core");
const chromium = require("@sparticuz/chromium");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const cors = require('cors');
const line = require('@line/bot-sdk');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { getStorage } = require('firebase-admin/storage');
const { promoteRenewal, handlePromoteRenewal } = require('./renewal/service.cjs');
const { SITE_URL, contextFor, menuMessage, cardMessage, decorateMessages, billMessage, richMenuAreas, richMenuHtml, RICH_MENU_W, RICH_MENU_H } = require('./line/presentation.cjs');
const { syncRoleMenu, installMenus } = require('./line/menus.cjs');
const { resolveIdentity, bindingMatches } = require('./line/identity.cjs');
const { garbageReply } = require('./line/garbage.cjs');
const landlordLine = require('./line/landlord.cjs');
const platform = require('./admin/service.cjs');
const platformSupport = require('./admin/support.cjs');
function onCall(options, handler) {
  return rawOnCall(options, async request => {
    if (request.auth) await platform.assertAccess(getFirestore(), request.auth.uid);
    return handler(request);
  });
}

// 模擬器模式：讓 Admin SDK verifyIdToken() 驗本地 Auth emulator 的 token
// 必須在 initializeApp() 之前設定
if (process.env.FUNCTIONS_EMULATOR === 'true') {
  process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
}

// 允許的 CORS 來源：模擬器用 localhost，生產環境用 Firebase Hosting 網域
const ALLOWED_ORIGINS = process.env.FUNCTIONS_EMULATOR === 'true'
  ? ['http://localhost:5000', 'http://localhost:5173', 'http://localhost:5174', 'http://localhost:4173', 'http://127.0.0.1:5173', 'http://127.0.0.1:5174']
  : ['https://rental-system-7675e.web.app', 'https://rental-system-7675e.firebaseapp.com'];

// Initialize Firebase Admin SDK (only once)
if (!getApps().length) {
  initializeApp();
}

exports.adminOperations = rawOnCall({ region: 'asia-east1', timeoutSeconds: 300 }, request => platform.handleAdmin(getFirestore(), getAuth(), request));
exports.platformSupport = rawOnCall({ region: 'asia-east1' }, request => platformSupport.handleSupport(getFirestore(), request));
exports.platformLineWebhook = onRequest({ region: 'asia-east1', cors: false, invoker: 'public' }, (req, res) => platformSupport.platformWebhook(getFirestore(), line, req, res));
exports.landlordLineBinding = onCall({ region: 'asia-east1' }, request => landlordLine.manage(getFirestore(), request));
exports.landlordLineWebhook = onRequest({ region: 'asia-east1', cors: false, invoker: 'public' }, (req, res) => landlordLine.webhook(getFirestore(), line, req, res, handleLandlordCommand, () => menuMessage('landlord')));
exports.platformNotificationCreated = onDocumentCreated({ document: 'platform_notifications/{notificationId}', region: 'asia-east1', retry: true }, event => platformSupport.deliver(getFirestore(), line, event.params.notificationId));
exports.adminLifecycle = rawOnCall({ region: 'asia-east1', timeoutSeconds: 540 }, request => require('./admin/lifecycle.cjs').handleLifecycle(getFirestore(), getAuth(), getStorage().bucket(), request));
exports.adminTenantAccount = rawOnCall({ region: 'asia-east1' }, request => require('./admin/accounts.cjs').handleTenantAccount(getFirestore(), getAuth(), request));

exports.smartTag = onCall({ region: 'asia-east1', maxInstances: 5 }, request =>
  require('./smarttag.cjs').handleSmartTag(getFirestore(), request));

// --- 輔助函式 ---
exports.promotePendingRenewal = onCall({ region: 'asia-east1' }, request =>
  handlePromoteRenewal(getFirestore(), FieldValue, request));
// 出帳在伺服端交易中完成；preview 與 commit 使用同一份規劃邏輯。
exports.generateMonthlyBills = onCall({ region: 'asia-east1', timeoutSeconds: 120 }, async request => {
  const { handleBilling } = await import('./billing/service.mjs');
  return handleBilling(getFirestore(), FieldValue, request);
});

function applyTemplate(template, data) {
  return template.replace(/{{(.*?)}}/g, (_, key) => {
    const value = data[key.trim()];
    return value !== undefined && value !== null ? value : '';
  });
}

function injectStyles(html) {
  const fontLinks = `
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;700&family=Noto+Serif+TC:wght@400;700&display=swap" rel="stylesheet">
  `;
  const customStyle = `
    <style>
      body { font-family: 'Noto Serif TC', 'Noto Sans TC', "標楷體", DFKai-SB, serif !important; }
      img { max-width: 100%; }
    </style>
  `;
  return html.replace('</head>', `${fontLinks}\n${customStyle}\n</head>`);
}

// --- 主程式 ---
// 啟用連結有效天數。與既有的填表邀請連結（onboardingInvite）一致，少一個要記的規則。
const ACTIVATION_TTL_DAYS = 7;

// 範本版本：骨架改版時遞增。舊合約已凍存當時骨架（signed_contracts.templateHtml），不受影響。
const TEMPLATE_VERSIONS = { Contract: 2, Guarantee: 1, Deposit: 1, MoveOutSummary: 1, BillStatement: 1 };

const templateFileFor = (templateType) => {
  switch (templateType) {
    case 'Guarantee': return 'guaranteeTemplate.html';
    case 'Deposit': return 'depositTemplate.html';
    case 'Contract': return 'contractTemplate.html';
    case 'MoveOutSummary': return 'moveoutSummaryTemplate.html';
    case 'BillStatement': return 'billStatementTemplate.html';
    default: return null;
  }
};

// 取得目前部署的範本骨架（raw HTML）+ 版本，供前端在簽署當下凍結進快照
exports.getContractTemplate = onRequest({ region: "asia-east1" }, async (req, res) => {
  const origin = req.headers.origin;
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  res.set('Access-Control-Allow-Origin', allowedOrigin);
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.set('Vary', 'Origin');
  if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
  if (req.method !== 'POST') { res.status(405).send('Method Not Allowed'); return; }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: missing token' });
    return;
  }
  try {
    await getAuth().verifyIdToken(authHeader.split('Bearer ')[1]);
  } catch (e) {
    logger.warn('getContractTemplate: invalid token', e.message);
    res.status(401).json({ error: 'Unauthorized: invalid token' });
    return;
  }

  const templateType = (req.body && req.body.templateType) || 'Contract';
  const templateFile = templateFileFor(templateType);
  if (!templateFile) { res.status(400).json({ error: '未知的模板類型' }); return; }
  const templatePath = path.join(__dirname, 'templates', templateFile);
  if (!fs.existsSync(templatePath)) { res.status(404).json({ error: '找不到模板檔案' }); return; }

  const html = fs.readFileSync(templatePath, 'utf8');
  res.json({ html, version: TEMPLATE_VERSIONS[templateType] || 1 });
});

// 租客上線：公開填表（免登入）。以 admin 權限驗證邀請碼並寫入提交，
// 避免開放未登入直接寫 Firestore（與本專案「不開放未登入寫入」一致）。
exports.onboardingInvite = onRequest({ region: "asia-east1" }, async (req, res) => {
  const origin = req.headers.origin;
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  res.set('Access-Control-Allow-Origin', allowedOrigin);
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  res.set('Vary', 'Origin');
  if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
  if (req.method !== 'POST') { res.status(405).send('Method Not Allowed'); return; }

  try {
    const db = getFirestore();
    const { code, action, submission } = req.body || {};
    if (!code || typeof code !== 'string') { res.status(400).json({ error: '缺少邀請碼' }); return; }

    const ref = db.collection('onboarding_invites').doc(code);
    const snap = await ref.get();
    if (!snap.exists) { res.status(404).json({ error: '邀請連結無效' }); return; }
    const inv = snap.data();
    if (await platform.isPaused(db, inv.landlordId)) { res.status(403).json({ error: '此房東服務已暫停' }); return; }
    const expired = inv.expireAt && Date.now() > inv.expireAt;

    if (action === 'info') {
      res.json({
        ok: true,
        status: inv.status,
        expired: !!expired,
        landlordName: inv.landlordName || '房東',
        landlordCode: inv.landlordCode || '',
        submitted: inv.status === 'submitted' || inv.status === 'confirmed',
      });
      return;
    }

    if (action === 'submit') {
      if (expired) { res.status(410).json({ error: '邀請連結已過期' }); return; }
      if (inv.status === 'confirmed') { res.status(409).json({ error: '此邀請已完成建檔' }); return; }
      const s = submission || {};
      const name = String(s.name || '').trim().slice(0, 50);
      const phone = String(s.phone || '').trim().slice(0, 30);
      if (!name || !phone) { res.status(400).json({ error: '請填寫姓名與電話' }); return; }
      const clean = {
        name, phone,
        idNumber: String(s.idNumber || '').trim().slice(0, 30),
        email: String(s.email || '').trim().slice(0, 100),
        emergencyContact: String(s.emergencyContact || '').trim().slice(0, 50),
      };
      await ref.update({ submission: clean, status: 'submitted', submittedAt: FieldValue.serverTimestamp() });
      res.json({ ok: true });
      return;
    }

    res.status(400).json({ error: '未知的操作' });
  } catch (e) {
    logger.error('onboardingInvite error', e);
    res.status(500).json({ error: '伺服器錯誤' });
  }
});

exports.generatePdf = onRequest({ memory: "1GiB", timeoutSeconds: 60, region: "asia-east1" }, async (req, res) => {

  // 1. CORS 設定：限制為允許的來源
  const origin = req.headers.origin;
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  res.set('Access-Control-Allow-Origin', allowedOrigin);
  res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, Content-Length, X-Requested-With');
  res.set('Vary', 'Origin');

  if (req.method === 'OPTIONS') {
    res.status(204).send('');
    return;
  }

  const corsHandler = cors({ origin: ALLOWED_ORIGINS });

  corsHandler(req, res, async () => {
    if (req.method !== 'POST') {
      return res.status(405).send('Method Not Allowed');
    }

    // 2. 身份驗證：驗證 Firebase ID Token
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized: missing token' });
    }
    try {
      await getAuth().verifyIdToken(authHeader.split('Bearer ')[1]);
    } catch (e) {
      logger.warn('generatePdf: invalid token', e.message);
      return res.status(401).json({ error: 'Unauthorized: invalid token' });
    }

    let browser = null;
    try {
      const data = req.body;
      const { templateType } = data;
      logger.info("收到 PDF 請求", { templateType });

      // 2. [關鍵] 自動判斷環境：Windows 本地開發 vs 雲端 Linux
      const isEmulator = process.env.FUNCTIONS_EMULATOR === "true";
      let executablePath;
      let launchArgs;

      if (isEmulator) {
        // --- 本地開發設定 ---
        logger.info("模式：本地模擬器 (使用 Windows Chrome)");
        // ⚠️ 請確認你的 Chrome 路徑是否正確
        executablePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
        launchArgs = []; 
      } else {
        // --- 雲端環境設定 ---
        logger.info("模式：雲端環境 (使用 @sparticuz/chromium)");
        executablePath = await chromium.executablePath();
        launchArgs = chromium.args;
      }

      // 3. 讀取模板：優先使用簽署時凍結的骨架（data.templateHtml），否則讀目前部署的範本檔
      let template = typeof data.templateHtml === 'string' && data.templateHtml.trim()
        ? data.templateHtml
        : null;
      if (!template) {
        const templateFile = templateFileFor(templateType);
        if (!templateFile) throw new Error('未知的模板類型');
        const templatePath = path.join(__dirname, 'templates', templateFile);
        if (!fs.existsSync(templatePath)) {
          throw new Error(`找不到模板檔案: ${templatePath}`);
        }
        template = fs.readFileSync(templatePath, 'utf8');
      }

      // 4. 產生 PDF
      template = injectStyles(template);
      const filledHtml = applyTemplate(template, data);

      browser = await puppeteer.launch({
        args: launchArgs,
        defaultViewport: chromium.defaultViewport,
        executablePath: executablePath,
        headless: "new",
        ignoreHTTPSErrors: true,
      });

      const page = await browser.newPage();
      await page.setContent(filledHtml, { 
        waitUntil: ['domcontentloaded', 'networkidle0'],
        timeout: 30000 
      });

      // 邊界：範本若自帶滿版 A4 版面（如 BillStatement 的 .sheet 210x297mm）需傳 pdfMargin 全 0，
      // 否則內容會超出可列印區、產生空白頁。未指定時沿用原本的 10mm。
      const pdfMargin = data.pdfMargin && typeof data.pdfMargin === 'object'
        ? data.pdfMargin
        : { top: '10mm', bottom: '10mm', left: '10mm', right: '10mm' };

      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: pdfMargin
      });

      // ========== 修改開頭 ==========
      // 1. 強制設定內容類型
      res.setHeader('Content-Type', 'application/pdf');
      
      // 2. 加上 Content-Length，讓前端知道這是二進位檔案的長度，避免瀏覽器誤判
      res.setHeader('Content-Length', pdfBuffer.length);
      
      const filename = encodeURIComponent(`Document-${Date.now()}.pdf`);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

      // 3. 使用 res.end() 取代 res.send()
      // res.send() 有時會嘗試序列化 Buffer，res.end() 則是直接寫入原始二進位流並關閉連線
      res.end(pdfBuffer, 'binary');
      // ========== 修改結尾 ==========

    } catch (error) {
      logger.error("PDF 產生失敗", error);
      res.status(500).json({ error: 'PDF 產生失敗', details: error.message });
    } finally {
      if (browser) await browser.close();
    }
  });
});

// ============================================================
// LINE Bot Integration
// ============================================================

/**
 * Helper: load LINE config for a specific landlord
 * - 本地模擬器：讀 .env（LINE_CHANNEL_SECRET / LINE_CHANNEL_ACCESS_TOKEN / LINE_LANDLORD_ID）
 * - 生產環境：從 Firestore line_configs/{landlordId} 讀取（多房東架構）
 */
async function getLineConfig(landlordId, { allowPaused = false } = {}) {
  if (!allowPaused && await platform.isPaused(getFirestore(), landlordId)) throw new Error('房東服務已暫停');
  if (!landlordId) throw new Error('缺少 landlordId，無法載入 LINE 設定');

  // 本地開發：直接從 .env 讀取
  if (process.env.FUNCTIONS_EMULATOR === 'true') {
    const channelSecret = process.env.LINE_CHANNEL_SECRET;
    const channelAccessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;
    const envLandlordId = process.env.LINE_LANDLORD_ID;
    if (!channelSecret || !channelAccessToken || !envLandlordId || envLandlordId === 'your_firebase_uid_here') {
      throw new Error('請在 functions/.env 填入 LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN、LINE_LANDLORD_ID');
    }
    return { channelSecret, channelAccessToken, landlordId: envLandlordId, ownerLineUserId: process.env.LINE_OWNER_USER_ID };
  }

  // 生產環境：每位房東各自的設定文件
  const db = getFirestore();
  const snap = await db.collection('line_configs').doc(landlordId).get();
  if (!snap.exists) throw new Error(`房東 ${landlordId} 尚未設定 LINE Bot，請至「系統設定 → LINE Bot」頁面填入金鑰`);
  const data = snap.data();
  if (!data.channelSecret || !data.channelAccessToken) {
    throw new Error('LINE 設定不完整，請至「系統設定 → LINE Bot」頁面確認所有欄位');
  }
  return { ...data, landlordId };
}

// ============================================================
// LINE Bot Command Handler (Pull 查詢)
// ============================================================

const COMMAND_KEYWORDS = new Set([
  '帳單', '查帳單', '繳費',
  '電費', '電表', '抄表',
  '合約', '租約',
  '公告',
  '報修', '維修',
  '選單', '主選單', '功能', '說明', 'help', 'menu', '綁定帳號', '聯繫房東',
]);

/** 帳單尚欠金額：扣掉部分付款的已收（paidAmount）；已結清為 0 */
const billOutstanding = (b) => {
  if (b.status === 'completed' || b.status === 'paid') return 0;
  const amount = Number(b.totalAmount || b.amount || 0);
  return Math.max(0, amount - (Number(b.paidAmount) || 0));
};

const quickReplyClient = (client, role, context) => ({
  replyMessage: ({ replyToken, messages }) =>
    client.replyMessage({ replyToken, messages: decorateMessages(messages, role, context) }),
});

const buildBillFlex = (bills, total, nearestDue) => billMessage(bills, total, nearestDue, billOutstanding);

/**
 * Handle a command from a tenant via LINE.
 * Returns true if handled (caller should skip saving to Firestore), false otherwise.
 */
async function handleCommand(cmd, tenantUid, config, client, replyToken, db) {
  const t = cmd.trim();
  if (!COMMAND_KEYWORDS.has(t)) return false;
  const role = tenantUid ? 'tenant' : 'unbound';
  client = quickReplyClient(client, role, contextFor(t, role));
  if (t === '綁定帳號') {
    await client.replyMessage({ replyToken, messages: [menuMessage('unbound')] });
    return true;
  }
  if (t === '聯繫房東') {
    await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '聯繫房東\n請直接在這個聊天室輸入您的問題，訊息會送達房東。' }] });
    return true;
  }

  const unbound = [{ type: 'text', text: '⚠️ 您尚未綁定帳號，請先至系統取得綁定碼完成綁定。\n\n傳送「選單」查看可用指令。' }];

  try {
    // ── 選單 ──────────────────────────────────────────────
    if (['選單', '主選單', '功能', '說明', 'help', 'menu'].includes(t)) {
      await client.replyMessage({ replyToken, messages: [menuMessage(role)] });
      return true;
    }

    // ── 帳單 ──────────────────────────────────────────────
    if (['帳單', '查帳單', '繳費'].includes(t)) {
      if (!tenantUid) { await client.replyMessage({ replyToken, messages: unbound }); return true; }
      const snap = await db.collection('bills')
        .where('tenantId', '==', tenantUid)
        .where('status', 'in', ['pending', 'overdue'])
        .orderBy('date', 'desc').limit(5).get();
      if (snap.empty) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '✅ 目前沒有未繳帳單，感謝您按時繳費！' }] });
        return true;
      }
      const bills = snap.docs.map(d => d.data());
      const total = bills.reduce((s, b) => s + billOutstanding(b), 0);
      const nearestDue = bills.reduce((m, b) => (!m || b.dueDate < m) ? b.dueDate : m, '');
      await client.replyMessage({ replyToken, messages: [buildBillFlex(bills, total, nearestDue)] });
      return true;
    }

    // ── 電費 ──────────────────────────────────────────────
    if (['電費', '電表', '抄表'].includes(t)) {
      if (!tenantUid) { await client.replyMessage({ replyToken, messages: unbound }); return true; }
      const tenantSnap = await db.collection('tenants').where('uid', '==', tenantUid).limit(1).get();
      if (tenantSnap.empty) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '⚠️ 找不到您的租客資料，請聯繫房東確認。' }] });
        return true;
      }
      const tenantData = tenantSnap.docs[0].data();
      // 優先用 roomId，若無則用 room 名稱查 rooms collection 取得 id
      let roomId = tenantData.roomId;
      let roomDisplayName = tenantData.roomName || tenantData.room || roomId;
      if (!roomId && tenantData.room) {
        const roomSnap = await db.collection('rooms')
          .where('landlordId', '==', tenantData.landlordId)
          .where('name', '==', tenantData.room).limit(1).get();
        if (!roomSnap.empty) {
          roomId = roomSnap.docs[0].id;
          roomDisplayName = tenantData.room;
        }
      }
      if (!roomId) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '⚠️ 找不到您的房間資料，請聯繫房東確認。' }] });
        return true;
      }
      const meterSnap = await db.collection('meter_readings')
        .where('roomId', '==', roomId).orderBy('yearMonth', 'desc').limit(1).get();
      if (meterSnap.empty) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '⚡ 尚無電表記錄，請聯繫房東確認。' }] });
        return true;
      }
      const latest = meterSnap.docs[0].data();
      // 用電量：優先用文件內已計算的 usage，其次從 currentReading - lastReading 自算
      const usageVal = (latest.usage != null)
        ? Number(latest.usage).toFixed(1)
        : (latest.currentReading != null && latest.lastReading != null)
          ? (latest.currentReading - latest.lastReading).toFixed(1)
          : null;
      const dateStr = latest.periodEnd || (latest.createdAt?.toDate ? latest.createdAt.toDate().toLocaleDateString('zh-TW') : '-');
      let text = `⚡ 電表記錄 - ${roomDisplayName}\n━━━━━━━━━━\n抄表期間：${dateStr}\n本期度數：${latest.currentReading} 度`;
      if (latest.lastReading != null) text += `\n上期度數：${latest.lastReading} 度`;
      if (usageVal !== null) text += `\n本期用電：${usageVal} 度`;
      if (latest.cost) text += `\n電費金額：NT$${Number(latest.cost).toLocaleString()}`;
      text += '\n━━━━━━━━━━\n如有疑問請聯繫房東';
      await client.replyMessage({ replyToken, messages: [{ type: 'text', text }] });
      return true;
    }

    // ── 合約 ──────────────────────────────────────────────
    if (['合約', '租約'].includes(t)) {
      if (!tenantUid) { await client.replyMessage({ replyToken, messages: unbound }); return true; }
      const snap = await db.collection('contracts')
        .where('tenantId', '==', tenantUid).orderBy('createdAt', 'desc').limit(1).get();
      if (snap.empty) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '📋 目前沒有合約記錄，請聯繫房東。' }] });
        return true;
      }
      const c = snap.docs[0].data();
      const endDate = c.endDate || c.leaseEnd || '';
      let daysLeft = '';
      if (endDate) {
        const diff = Math.ceil((new Date(endDate) - new Date()) / 864e5);
        daysLeft = diff > 0 ? `剩餘 ${diff} 天` : '⚠️ 已到期';
      }
      const rent = Number(c.monthlyRent || c.rent || 0);
      let text = `📋 您的合約資訊\n━━━━━━━━━━\n租期：${c.startDate||'-'} ~ ${endDate||'-'}`;
      if (daysLeft) text += `\n${daysLeft}`;
      if (rent) text += `\n月租金：NT$${rent.toLocaleString()}`;
      if (c.roomName || c.roomNumber) text += `\n房號：${c.roomName||c.roomNumber}`;
      text += '\n━━━━━━━━━━\n如需續約請聯繫房東';
      await client.replyMessage({ replyToken, messages: [{ type: 'text', text }] });
      return true;
    }

    // ── 公告 ──────────────────────────────────────────────
    if (t === '公告') {
      const snap = await db.collection('announcements')
        .where('landlordId', '==', config.landlordId).orderBy('createdAt', 'desc').limit(3).get();
      if (snap.empty) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '📢 目前沒有公告。' }] });
        return true;
      }
      const lines = snap.docs.map((d, i) => {
        const a = d.data();
        const date = a.createdAt?.toDate ? a.createdAt.toDate().toLocaleDateString('zh-TW') : '';
        const body = (a.content||'').substring(0, 60).replace(/\n/g, ' ');
        return `${i+1}. ${a.title||'公告'}${date?` (${date})`:''}\n   ${body}${(a.content||'').length>60?'…':''}`;
      }).join('\n\n');
      await client.replyMessage({ replyToken, messages: [{ type: 'text', text:
        `📢 最新公告\n━━━━━━━━━━\n${lines}\n━━━━━━━━━━\n詳細內容請至系統查看`,
      }] });
      return true;
    }

    // ── 報修 ──────────────────────────────────────────────
    if (['報修', '維修'].includes(t)) {
      if (!tenantUid) { await client.replyMessage({ replyToken, messages: unbound }); return true; }
      const snap = await db.collection('repair_requests')
        .where('tenantId', '==', tenantUid).orderBy('createdAt', 'desc').limit(5).get();

      const repairPageBtn = {
        type: 'uri',
        label: '前往報修頁面',
        uri: 'https://rental-system-7675e.web.app/tenant/repairs?openExternalBrowser=1',
      };

      if (snap.empty) {
        await client.replyMessage({ replyToken, messages: [{
          type: 'template', altText: '🔧 您目前沒有報修紀錄',
          template: { type: 'buttons', text: '您目前沒有報修紀錄，如需提交新的報修請點下方按鈕。', actions: [repairPageBtn] },
        }] });
        return true;
      }

      const statusMap = { pending: '待處理', processing: '處理中', resolved: '已解決', closed: '已關閉' };
      const allDone = snap.docs.every(d => ['resolved', 'closed'].includes(d.data().status));

      if (allDone) {
        await client.replyMessage({ replyToken, messages: [{
          type: 'template', altText: '🔧 所有報修已完成',
          template: { type: 'buttons', text: '您最近的報修項目皆已完成處理，如有新的維修需求請點下方按鈕。', actions: [repairPageBtn] },
        }] });
        return true;
      }

      const lines = snap.docs.map(d => {
        const r = d.data();
        const date = r.createdAt?.toDate ? r.createdAt.toDate().toLocaleDateString('zh-TW') : '';
        return `• ${r.type||'報修'} | ${statusMap[r.status]||r.status}\n  ${(r.description||'').substring(0,30)}${date?` (${date})`:''}`;
      }).join('\n');
      await client.replyMessage({ replyToken, messages: [{ type: 'text', text:
        `🔧 您的報修紀錄\n━━━━━━━━━━\n${lines}\n━━━━━━━━━━\n共 ${snap.size} 筆\n\n如需新增或查看詳情：\nhttps://rental-system-7675e.web.app/tenant/repairs?openExternalBrowser=1`,
      }] });
      return true;
    }

  } catch (e) {
    logger.error('handleCommand error', { cmd, error: e.message });
    await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '⚠️ 查詢時發生錯誤，請稍後再試或直接傳訊聯繫房東。' }] }).catch(() => {});
    return true;
  }

  return false;
}

/**
 * Handle a command from the LANDLORD (channel owner) via LINE.
 * 房東用自己的官方帳號查詢名下租客狀態。永遠回傳 true（房東頻道訊息不存為租客訊息）。
 */
async function handleLandlordCommand(cmd, config, client, replyToken, db) {
  const raw = (cmd || '').trim();
  const [head, ...rest] = raw.split(/\s+/);
  const arg = rest.join(' ').trim();
  const lid = config.landlordId;
  const today = new Date().toISOString().split('T')[0];
  client = quickReplyClient(client, 'landlord', contextFor(head, 'landlord'));

  const menu = () => client.replyMessage({ replyToken, messages: [menuMessage('landlord')] });

  // 取得某房號最新電表（回傳格式化字串或 null）
  const meterTextByRoom = async (roomName) => {
    const roomSnap = await db.collection('rooms')
      .where('landlordId', '==', lid).where('name', '==', roomName).limit(1).get();
    if (roomSnap.empty) return null;
    const roomId = roomSnap.docs[0].id;
    const meterSnap = await db.collection('meter_readings')
      .where('roomId', '==', roomId).orderBy('yearMonth', 'desc').limit(1).get();
    if (meterSnap.empty) return null;
    const m = meterSnap.docs[0].data();
    const usage = (m.usage != null) ? Number(m.usage).toFixed(1)
      : (m.currentReading != null && m.lastReading != null) ? (m.currentReading - m.lastReading).toFixed(1) : null;
    const dateStr = m.periodEnd || (m.createdAt?.toDate ? m.createdAt.toDate().toLocaleDateString('zh-TW') : '-');
    let s = `抄表期間：${dateStr}\n本期度數：${m.currentReading} 度`;
    if (m.lastReading != null) s += `\n上期度數：${m.lastReading} 度`;
    if (usage !== null) s += `\n本期用電：${usage} 度`;
    if (m.cost) s += `\n電費金額：NT$${Number(m.cost).toLocaleString()}`;
    return s;
  };

  try {
    // ── 選單 ──────────────────────────────────────────────
    if (['選單', '主選單', '功能', '說明', 'help', 'menu'].includes(head)) {
      await menu();
      return true;
    }

    // ── 租客 <房號或姓名>：綜合查詢 ─────────────────────────
    if (['租客', '查租客'].includes(head)) {
      if (!arg) { await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '請輸入房號或姓名，例：租客 402' }] }); return true; }
      const tenantsSnap = await db.collection('tenants').where('landlordId', '==', lid).get();
      const matches = tenantsSnap.docs.map(d => ({ id: d.id, ...d.data() }))
        .filter(t => !t.isHistorical &&
          (String(t.room || t.roomNumber || '') === arg || String(t.name || '') === arg ||
           String(t.room || t.roomNumber || '').includes(arg) || String(t.name || '').includes(arg)));
      if (matches.length === 0) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: `查無「${arg}」的在租租客，請確認房號或姓名。` }] });
        return true;
      }
      const tn = matches[0];
      const roomName = tn.room || tn.roomNumber || '';

      // 繳費（未繳/逾期）
      const billSnap = await db.collection('bills')
        .where('landlordId', '==', lid).where('relatedTenantDocId', '==', tn.id)
        .where('status', 'in', ['pending', 'overdue']).get();
      let owe = 0, overdueN = 0;
      billSnap.docs.forEach(d => {
        const b = d.data();
        owe += billOutstanding(b);
        if (b.status === 'overdue' || (b.dueDate && b.dueDate < today)) overdueN++;
      });
      const payLine = billSnap.empty ? '✅ 無未繳' : `⚠️ 未繳 ${billSnap.size} 筆 / NT$${owe.toLocaleString()}${overdueN ? `（逾期 ${overdueN}）` : ''}`;

      // 合約到期
      const endDate = tn.leaseEnd || '';
      let leaseLine = '—';
      if (endDate) {
        const diff = Math.ceil((new Date(endDate) - new Date()) / 864e5);
        leaseLine = `${endDate}（${diff > 0 ? `剩 ${diff} 天` : '已到期'}）`;
      }

      // 報修（待處理/處理中）
      let repairLine = '✅ 無';
      if (tn.uid) {
        const rep = await db.collection('repair_requests')
          .where('tenantId', '==', tn.uid).where('status', 'in', ['pending', 'processing']).get();
        if (!rep.empty) repairLine = `🔧 ${rep.size} 筆待處理`;
      }

      // 電表
      const meterTxt = roomName ? await meterTextByRoom(roomName) : null;

      let text =
        `👤 ${tn.name || '租客'}${roomName ? `（${roomName}）` : ''}\n━━━━━━━━━━\n` +
        `💰 繳費：${payLine}\n` +
        `📅 合約到期：${leaseLine}\n` +
        `🔧 報修：${repairLine}`;
      if (meterTxt) text += `\n━━━━━━━━━━\n⚡ 最新電表\n${meterTxt}`;
      await client.replyMessage({ replyToken, messages: [{ type: 'text', text }] });
      return true;
    }

    // ── 欠費 / 逾期 ────────────────────────────────────────
    if (['欠費', '逾期', '催繳'].includes(head)) {
      const snap = await db.collection('bills')
        .where('landlordId', '==', lid).where('status', 'in', ['pending', 'overdue']).get();
      const byTenant = {};
      snap.docs.forEach(d => {
        const b = d.data();
        const isOverdue = b.status === 'overdue' || (b.dueDate && b.dueDate < today);
        if (!isOverdue) return;
        const key = b.tenantName || b.relatedTenantDocId || '租客';
        byTenant[key] = byTenant[key] || { amount: 0, count: 0, due: '' };
        byTenant[key].amount += billOutstanding(b);
        byTenant[key].count++;
        if (!byTenant[key].due || (b.dueDate && b.dueDate < byTenant[key].due)) byTenant[key].due = b.dueDate || '';
      });
      const names = Object.keys(byTenant);
      if (names.length === 0) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '✅ 目前沒有逾期租客，收款正常！' }] });
        return true;
      }
      let total = 0;
      const lines = names.map(n => {
        const v = byTenant[n]; total += v.amount;
        return `• ${n}：NT$${v.amount.toLocaleString()}（${v.count} 筆${v.due ? `，最早 ${v.due}` : ''}）`;
      }).join('\n');
      await client.replyMessage({ replyToken, messages: [{ type: 'text', text:
        `💰 逾期租客（${names.length} 人）\n━━━━━━━━━━\n${lines}\n━━━━━━━━━━\n合計：NT$${total.toLocaleString()}`,
      }] });
      return true;
    }

    // ── 到期 ──────────────────────────────────────────────
    if (['到期', '租約', '合約'].includes(head)) {
      const snap = await db.collection('contracts')
        .where('landlordId', '==', lid).where('status', '==', 'active').get();
      const rsLabel = { pending: '待回覆', confirmed: '已確認續租', declined: '不續租' };
      const items = snap.docs.map(d => d.data())
        .map(c => ({ ...c, _end: c.endDate || c.leaseEnd || '' }))
        .filter(c => {
          if (!c._end) return false;
          const diff = Math.ceil((new Date(c._end) - new Date()) / 864e5);
          return diff <= 90;
        })
        .sort((a, b) => a._end.localeCompare(b._end));
      if (items.length === 0) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '✅ 90 天內沒有租約到期。' }] });
        return true;
      }
      const lines = items.map(c => {
        const diff = Math.ceil((new Date(c._end) - new Date()) / 864e5);
        const left = diff > 0 ? `剩 ${diff} 天` : '⚠️ 已到期';
        const rs = c.renewalStatus ? `｜${rsLabel[c.renewalStatus] || c.renewalStatus}` : '';
        return `• ${c.tenantName || '租客'}${c.roomNumber || c.roomName ? `（${c.roomNumber || c.roomName}）` : ''}\n  ${c._end}（${left}）${rs}`;
      }).join('\n');
      await client.replyMessage({ replyToken, messages: [{ type: 'text', text:
        `📅 90 天內到期租約（${items.length} 筆）\n━━━━━━━━━━\n${lines}`,
      }] });
      return true;
    }

    // ── 電費 <房號> ───────────────────────────────────────
    if (['電費', '電表', '抄表'].includes(head)) {
      if (!arg) { await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '請輸入房號，例：電費 402' }] }); return true; }
      const meterTxt = await meterTextByRoom(arg);
      if (!meterTxt) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: `查無「${arg}」的電表記錄，請確認房號。` }] });
        return true;
      }
      await client.replyMessage({ replyToken, messages: [{ type: 'text', text: `⚡ ${arg} 電表\n━━━━━━━━━━\n${meterTxt}` }] });
      return true;
    }

    // ── 報修 ──────────────────────────────────────────────
    if (['報修', '維修'].includes(head)) {
      const snap = await db.collection('repair_requests')
        .where('landlordId', '==', lid).where('status', 'in', ['pending', 'processing']).get();
      if (snap.empty) {
        await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '✅ 目前沒有待處理的報修。' }] });
        return true;
      }
      const statusMap = { pending: '待處理', processing: '處理中' };
      const items = snap.docs.map(d => d.data())
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      const lines = items.map(r => {
        const room = r.roomName || r.room || r.roomId || '';
        return `• ${r.tenantName || '租客'}${room ? `（${room}）` : ''}｜${statusMap[r.status] || r.status}\n  ${r.type || '報修'}：${(r.description || '').substring(0, 30)}`;
      }).join('\n');
      await client.replyMessage({ replyToken, messages: [{ type: 'text', text:
        `🔧 待處理報修（${snap.size} 筆）\n━━━━━━━━━━\n${lines}`,
      }] });
      return true;
    }

    // 非指令 → 回房東選單
    await menu();
    return true;
  } catch (e) {
    logger.error('handleLandlordCommand error', { cmd, error: e.message });
    await client.replyMessage({ replyToken, messages: [{ type: 'text', text: '⚠️ 查詢時發生錯誤，請稍後再試。' }] }).catch(() => {});
    return true;
  }
}

/**
 * lineWebhook — receives events from LINE platform
 * Webhook URL: https://asia-east1-rental-8897a.cloudfunctions.net/lineWebhook?lid={landlordId}
 * 每位房東在 LINE Developers Console 填入各自帶有 ?lid= 的 URL
 */
exports.lineWebhook = onRequest(
  { region: 'asia-east1', cors: false, invoker: 'public' },
  async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).send('Method Not Allowed');
    }

    // 從 query 參數取得房東 ID
    const landlordId = req.query.lid;
    if (!landlordId) {
      logger.warn('lineWebhook: missing ?lid= query param');
      return res.status(400).json({ error: 'Missing landlord ID (?lid=)' });
    }

    // LINE webhook verification ping has empty events — return 200 immediately
    const events = req.body?.events;
    if (Array.isArray(events) && events.length === 0) {
      logger.info('LINE webhook verification ping received', { landlordId });
      return res.status(200).json({ status: 'ok' });
    }

    let config;
    try {
      config = await getLineConfig(landlordId, { allowPaused: true });
    } catch (e) {
      logger.error('LINE config error:', e.message);
      return res.status(500).json({ error: e.message });
    }

    // Verify LINE signature using raw body
    const signature = req.headers['x-line-signature'];
    const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body));
    if (!signature || !line.validateSignature(rawBody, config.channelSecret, signature)) {
      logger.warn('Invalid LINE signature — possible spoofed request');
      return res.status(401).json({ error: 'Invalid signature' });
    }

    const db = getFirestore();
    const client = new line.messagingApi.MessagingApiClient({
      channelAccessToken: config.channelAccessToken,
    });

    if (await platform.isPaused(db, landlordId)) {
      for (const event of events) if (event.replyToken) await client.replyMessage({ replyToken: event.replyToken, messages: [{ type: 'text', text: '此房東的服務目前暫停，請聯繫房東或平台客服。' }] });
      return res.json({ status: 'paused' });
    }
    logger.info(`LINE webhook: ${events.length} event(s) received`);
    const sharedLandlordChannel = await landlordLine.config(db);
    const formerOwnerLineUserId = sharedLandlordChannel ? config.ownerLineUserId : null;
    if (sharedLandlordChannel) config.ownerLineUserId = null;

    const BINDING_CODE_RE = /^[0-9]{6}$/;

    for (const event of events) {
      if (event.type === 'message' && event.source?.type === 'user' && event.replyToken &&
          ['text', 'location'].includes(event.message?.type)) {
        const response = await garbageReply(event.message);
        if (response) {
          await client.replyMessage({ replyToken: event.replyToken, messages: [response] });
          continue;
        }
      }
      if (event.type !== 'follow' && (event.type !== 'message' || event.message?.type !== 'text')) continue;

      const lineUserId = event.source?.userId;
      if (!lineUserId) continue;

      const messageText = event.message?.text?.trim() || '';
      if (sharedLandlordChannel && (formerOwnerLineUserId === lineUserId || landlordLine.isBindingCode(messageText))) {
        if (formerOwnerLineUserId === lineUserId) {
          await syncRoleMenu(client, config, lineUserId, 'unbound')
            .catch(error => logger.warn('舊房東選單切換失敗', { error: error.message }));
        }
        await client.replyMessage({ replyToken: event.replyToken, messages: [{ type: 'text', text: `房東功能已移至平台房東管理頻道 ${sharedLandlordChannel.botId}。請至系統設定取得綁定碼。` }] });
        continue;
      }
      const usersSnap = await db.collection('users').where('lineUserId', '==', lineUserId).get();
      const identity = resolveIdentity(config, lineUserId, usersSnap.docs.map(doc => ({ ...doc.data(), id: doc.id })));
      await syncRoleMenu(client, config, lineUserId, identity.role)
        .catch(error => logger.warn('角色選單切換失敗', { error: error.message }));
      if (event.type === 'follow') {
        await client.replyMessage({ replyToken: event.replyToken, messages: [menuMessage(identity.role)] });
        continue;
      }

      // Get LINE user's display name
      let displayName = 'LINE 用戶';
      try {
        const profile = await client.getProfile(lineUserId);
        displayName = profile.displayName;
      } catch (e) {
        logger.warn('Cannot get LINE profile', { lineUserId });
      }

      // --- 綁定碼處理 ---
      if (BINDING_CODE_RE.test(messageText)) {
        const bindingSnap = await db.collection('line_bindings').doc(messageText).get();

        if (!bindingSnap.exists) {
          await client.replyMessage({
            replyToken: event.replyToken,
            messages: [cardMessage('綁定碼無效\n請重新至租屋系統取得新的綁定碼。', 'unbound')],
          });
          continue;
        }

        const bindingData = bindingSnap.data();
        if (sharedLandlordChannel && bindingData.type === 'landlord') {
          await client.replyMessage({ replyToken: event.replyToken, messages: [{ type: 'text', text: '請到房東系統設定取得新的綁定碼，並傳送到平台房東管理頻道。' }] });
          continue;
        }
        const bindingUser = bindingData.type === 'landlord' ? null : (await db.collection('users').doc(bindingData.uid).get()).data();
        if (!bindingMatches(config, bindingData, bindingUser)) {
          await client.replyMessage({ replyToken: event.replyToken, messages: [cardMessage('無法綁定\n此綁定碼不屬於這位房東，請確認您加入的是正確的 LINE 帳號。', 'unbound')] });
          continue;
        }
        if (bindingData.expiresAt.toMillis() < Date.now()) {
          await bindingSnap.ref.delete();
          await client.replyMessage({
            replyToken: event.replyToken,
            messages: [cardMessage('綁定碼已過期\n有效期為 10 分鐘，請重新取得新的綁定碼。', 'unbound')],
          });
          continue;
        }

        // 區分房東綁定 vs 租客綁定
        if (bindingData.type === 'landlord') {
          // 房東：將 LINE userId 存入 line_configs
          await db.collection('line_configs').doc(bindingData.uid).set({
            ownerLineUserId: lineUserId,
            ownerLineDisplayName: displayName,
            ownerLineBindingAt: FieldValue.serverTimestamp(),
          }, { merge: true });
          await bindingSnap.ref.delete();
          await client.replyMessage({
            replyToken: event.replyToken,
            messages: [cardMessage(`房東綁定成功\n您好，${displayName}，系統通知會傳送到這裡。請使用下方選單查詢物業狀態。`, 'landlord')],
          });
          config.ownerLineUserId = lineUserId;
          await syncRoleMenu(client, config, lineUserId, 'landlord').catch(error => logger.warn('角色選單切換失敗', { error: error.message }));
          logger.info('Landlord LINE binding successful', { uid: bindingData.uid, lineUserId, displayName });
        } else {
          // 租客：更新 users 帳號
          await db.collection('users').doc(bindingData.uid).update({
            lineUserId,
            lineDisplayName: displayName,
            lineBindingAt: FieldValue.serverTimestamp(),
          });
          await bindingSnap.ref.delete();
          await client.replyMessage({
            replyToken: event.replyToken,
            messages: [cardMessage(`租客綁定成功\n您好，${displayName}，您可以查詢帳單、用電、合約與報修進度，也能直接傳訊聯繫房東。`, 'tenant')],
          });
          await syncRoleMenu(client, config, lineUserId, 'tenant').catch(error => logger.warn('角色選單切換失敗', { error: error.message }));
          logger.info('LINE binding successful', { uid: bindingData.uid, lineUserId, displayName });
        }
        continue;
      }

      const tenantId = identity.tenantId;
      displayName = identity.name || displayName;

      // --- 房東本人發話：走房東查詢指令（永遠處理，不存為租客訊息）---
      if (config.ownerLineUserId && lineUserId === config.ownerLineUserId) {
        await handleLandlordCommand(messageText, config, client, event.replyToken, db);
        continue;
      }

      // --- 指令處理（帳單/電費/合約/公告/報修/選單）---
      const isCmd = await handleCommand(messageText, tenantId, config, client, event.replyToken, db);
      if (isCmd) continue;

      // Store message in Firestore (only non-command messages)
      await db.collection('messages').add({
        landlordId: config.landlordId,
        tenantId,
        tenantName: displayName,
        lineUserId,
        subject: 'LINE 訊息',
        content: messageText,
        source: 'line',
        isRead: false,
        reply: null,
        createdAt: FieldValue.serverTimestamp(),
      });

      // Auto-reply: message received + keyword hints
      await client.replyMessage({
        replyToken: event.replyToken,
        messages: [cardMessage('訊息已送達\n請等候房東回覆，您也可以使用下方主選單查詢其他資訊。', identity.role)],
      }).catch(e => logger.warn('Auto-reply failed', { error: e.message }));

      logger.info('LINE message saved', { lineUserId, displayName, text: messageText.substring(0, 50) });
    }

    res.status(200).json({ status: 'ok' });
  }
);

// ============================================================
// LINE Rich Menu（圖文選單）
// ============================================================

/**
 * 圖文選單依角色提供查詢指令與網頁操作入口。
 */
/** 產生圖文選單底圖（沿用既有的 puppeteer/chromium，不必再加相依） */
async function renderRichMenuImage(_title, role = 'tenant') {
  const isEmulator = process.env.FUNCTIONS_EMULATOR === 'true';
  const executablePath = isEmulator
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : await chromium.executablePath();
  const launchArgs = isEmulator ? [] : chromium.args;

  const browser = await puppeteer.launch({
    args: launchArgs,
    executablePath,
    headless: 'new',
    ignoreHTTPSErrors: true,
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: RICH_MENU_W, height: RICH_MENU_H, deviceScaleFactor: 1 });
    await page.setContent(richMenuHtml('租賃管家', role), { waitUntil: 'load', timeout: 30000 });
    const hasFont = await page.evaluate(async () => {
      const fonts = await document.fonts.load('700 86px "Noto Sans TC"', '服務');
      await document.fonts.ready;
      return fonts.length > 0;
    });
    if (!hasFont) throw new Error('中文字型載入失敗，請稍後重試建立選單');
    return await page.screenshot({ type: 'png' });
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * setupLineRichMenu — 建立／更新房東頻道的圖文選單並設為預設。
 * 舊的選單會一併刪除，否則每按一次就在 LINE 後台多留一份垃圾。
 */
exports.setupLineRichMenu = onCall(
  { region: 'asia-east1', memory: '1GiB', timeoutSeconds: 120 },
  async (request) => {
    if (!request.auth) throw new Error('Unauthenticated');
    const landlordId = request.auth.uid;

    const config = await getLineConfig(landlordId);
    const client = new line.messagingApi.MessagingApiClient({ channelAccessToken: config.channelAccessToken });
    const blobClient = new line.messagingApi.MessagingApiBlobClient({ channelAccessToken: config.channelAccessToken });

    const db = getFirestore();
    const menuName = String(request.data?.name || '租屋小幫手選單').slice(0, 300);

    const previous = (await db.collection('line_configs').doc(landlordId).get()).data() || {};
    const tenants = await db.collection('users').where('landlordId', '==', landlordId).get();
    const users = tenants.docs.filter(doc => doc.data().role === 'tenant' && doc.data().lineUserId)
      .map(doc => ({ id: doc.data().lineUserId, role: 'tenant' }));
    if (config.ownerLineUserId && !await landlordLine.config(db)) users.push({ id: config.ownerLineUserId, role: 'landlord' });
    const result = await installMenus({ client, blobClient, render: renderRichMenuImage, name: menuName,
      chatBarText: String(request.data?.chatBarText || '租賃管家服務').slice(0, 14), previous, users,
      save: ids => db.collection('line_configs').doc(landlordId).set({
        richMenuId: ids.unbound, richMenuIds: ids, richMenuUpdatedAt: FieldValue.serverTimestamp(),
      }, { merge: true }),
    });
    return { success: true, richMenuId: result.ids.unbound, pending: result.pending, cleanupPending: result.cleanupPending };

  }
);

/** removeLineRichMenu — 取消預設並刪除，聊天室回到純輸入列 */
exports.removeLineRichMenu = onCall(
  { region: 'asia-east1' },
  async (request) => {
    if (!request.auth) throw new Error('Unauthenticated');
    const landlordId = request.auth.uid;

    const config = await getLineConfig(landlordId);
    const client = new line.messagingApi.MessagingApiClient({ channelAccessToken: config.channelAccessToken });
    const db = getFirestore();

    const saved = (await db.collection('line_configs').doc(landlordId).get()).data() || {};
    const tenants = await db.collection('users').where('landlordId', '==', landlordId).get();
    const users = tenants.docs.filter(doc => doc.data().role === 'tenant' && doc.data().lineUserId)
      .map(doc => doc.data().lineUserId);
    if (config.ownerLineUserId) users.push(config.ownerLineUserId);
    for (const id of new Set(users)) await client.unlinkRichMenuIdFromUser(id);
    await client.cancelDefaultRichMenu();
    const ids = [...new Set([saved.richMenuId, ...Object.values(saved.richMenuIds || {})].filter(Boolean))];
    for (const id of ids) {
      try { await client.deleteRichMenu(id); }
      catch (error) { if (error.status !== 404 && error.statusCode !== 404) throw error; }
    }
    await db.collection('line_configs').doc(landlordId).set({
      richMenuId: FieldValue.delete(), richMenuIds: FieldValue.delete(),
      richMenuUpdatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    return { success: true };
  }
);


/**
 * sendLineReply — callable function for landlord to push reply to LINE user
 * Called from Messages.vue when replying to a LINE-sourced message
 */
exports.sendLineReply = onCall(
  { region: 'asia-east1' },
  async (request) => {
    // Auth check
    if (!request.auth) {
      throw new Error('Unauthenticated');
    }

    const { messageId, replyText, lineUserId } = request.data;
    if (!messageId || !replyText?.trim() || !lineUserId) {
      throw new Error('Missing required fields: messageId, replyText, lineUserId');
    }

    // 房東的 uid 即為 landlordId，讀取自己的 LINE 設定
    let config;
    try {
      config = await getLineConfig(request.auth.uid);
    } catch (e) {
      throw new Error(e.message);
    }

    const db = getFirestore();
    const client = new line.messagingApi.MessagingApiClient({
      channelAccessToken: config.channelAccessToken,
    });

    // Send Push Message to LINE user
    await client.pushMessage({
      to: lineUserId,
      messages: [{ type: 'text', text: replyText }],
    });
    logger.info('LINE push message sent', { lineUserId, preview: replyText.substring(0, 50) });

    // Update Firestore message doc
    await db.collection('messages').doc(messageId).update({
      reply: replyText,
      replyAt: FieldValue.serverTimestamp(),
      isRead: true,
    });

    return { success: true };
  }
);

/**
 * sendLineBillNotifications — callable: push bill reminder to all tenants with LINE bound
 * Called from Financials.vue "LINE 通知租客" button
 */
exports.sendLineBillNotifications = onCall(
  { region: 'asia-east1' },
  async (request) => {
    if (!request.auth) throw new Error('Unauthenticated');

    const { month, tenantId } = request.data; // month: 'YYYY-MM' (批次用), tenantId: 單一租客 uid (選填)
    if (!month && !tenantId) throw new Error('Missing required field: month or tenantId');

    // 房東的 uid 即為 landlordId
    let config;
    try {
      config = await getLineConfig(request.auth.uid);
    } catch (e) {
      throw new Error(e.message);
    }

    const db = getFirestore();
    const client = new line.messagingApi.MessagingApiClient({
      channelAccessToken: config.channelAccessToken,
    });

    // 查詢帳單：單一租客模式查全部待收/逾期；批次模式以當月待收為主，另附前期未繳
    let billsQuery = db.collection('bills')
      .where('landlordId', '==', config.landlordId)
      .where('type', '==', 'income')
      .where('status', 'in', ['pending', 'overdue']);

    if (tenantId) {
      // 單一租客：查該租客所有未繳帳單
      billsQuery = billsQuery.where('tenantId', '==', tenantId);
    }

    const billsSnap = await billsQuery.get();

    const openBills = billsSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(b => billOutstanding(b) > 0);
    let targetBills = openBills;
    if (!tenantId && month) {
      targetBills = openBills.filter(b => b.status === 'pending' && b.date && b.date.startsWith(month));
    }

    if (targetBills.length === 0) {
      return { sent: 0, message: tenantId ? '該租客目前沒有未繳帳單' : '本月沒有待收帳單' };
    }

    // Group by tenantId (auth uid) and look up lineUserId
    const tenantUids = [...new Set(targetBills.map(b => b.tenantId).filter(Boolean))];
    let sent = 0;

    for (const uid of tenantUids) {
      const userSnap = await db.collection('users').doc(uid).get();
      if (!userSnap.exists) continue;
      const userData = userSnap.data();
      if (!userData.lineUserId) continue;

      const tenantBills = targetBills.filter(b => b.tenantId === uid);
      const totalAmount = tenantBills.reduce((sum, b) => sum + billOutstanding(b), 0);
      const nearestDue = tenantBills.reduce((m, b) => (!m || b.dueDate < m) ? b.dueDate : m, '');
      const name = userData.name || '您';

      let text;
      if (tenantId) {
        // 單一租客提醒：列出各筆帳單
        const lines = tenantBills.map(b => `• ${b.description || b.date || '帳單'} NT$${billOutstanding(b).toLocaleString()}${b.status === 'overdue' ? '（已逾期）' : ''}`).join('\n');
        text = `💰 帳單繳費提醒\n\n${name}，您有 ${tenantBills.length} 筆未繳帳單：\n${lines}\n\n合計：NT$ ${totalAmount.toLocaleString()} 元\n最近截止：${nearestDue || '-'}\n\n如有疑問請直接回覆此訊息聯繫房東。`;
      } else {
        // 前期欠款要一起講，否則租客只繳本月的，舊欠款一直掛著沒人提
        const priorTotal = openBills
          .filter(b => b.tenantId === uid && b.date && b.date < `${month}-01`)
          .reduce((s, b) => s + billOutstanding(b), 0);
        const priorText = priorTotal > 0
          ? `，另有前期未繳 NT$ ${priorTotal.toLocaleString()} 元，合計 NT$ ${(totalAmount + priorTotal).toLocaleString()} 元`
          : '';
        text = `💰 ${month.replace('-', ' 年 ')} 月帳單提醒\n\n${name}，本月帳單共 NT$ ${totalAmount.toLocaleString()} 元${priorText}，請於 ${nearestDue || '-'} 前完成繳費。\n\n如有疑問請直接回覆此訊息聯繫房東。`;
      }

      try {
        await client.pushMessage({ to: userData.lineUserId, messages: [cardMessage(text, 'tenant')] });
        sent++;
        logger.info('LINE bill notification sent', { uid, lineUserId: userData.lineUserId });
      } catch (e) {
        logger.warn('Failed to send LINE notification', { uid, error: e.message });
      }
    }

    return { sent };
  }
);

// ============================================================
// Firestore Trigger: 帳單建立推播
// ============================================================

/**
 * notifyBillCreated — triggered when a new bill document is created in bills/{billId}
 * Pushes LINE notification to the tenant if they have LINE bound
 */
exports.notifyBillCreated = onDocumentCreated(
  { document: 'bills/{billId}', region: 'asia-east1' },
  async (event) => {
    const bill = event.data?.data();
    if (!bill || bill.suppressNotification || bill.adminOperationId || await platform.isPaused(getFirestore(), bill.landlordId)) return;

    // Only notify for income bills (收費單) with a tenant and landlord
    if (bill.type !== 'income' || !bill.tenantId || !bill.landlordId) return;
    // 預收餘額已全額沖抵的帳單，沒有要繳的錢
    if (billOutstanding(bill) <= 0) return;

    let config;
    try {
      config = await getLineConfig(bill.landlordId);
    } catch (e) {
      logger.warn('notifyBillCreated: LINE config error', { landlordId: bill.landlordId, error: e.message });
      return;
    }

    const db = getFirestore();
    const userSnap = await db.collection('users').doc(bill.tenantId).get();
    if (!userSnap.exists) return;
    const userData = userSnap.data();
    if (!userData.lineUserId) return;

    const client = new line.messagingApi.MessagingApiClient({
      channelAccessToken: config.channelAccessToken,
    });

    const amount = billOutstanding(bill);
    const name = userData.name || '您';
    const month = (bill.date || '').substring(0, 7).replace('-', ' 年 ') + ' 月';
    const dueDate = bill.dueDate || '-';
    const desc = bill.description || bill.title || '帳單';

    const text =
      `💰 新帳單通知\n━━━━━━━━━━\n${name}，您有一筆新帳單：\n\n` +
      `項目：${desc}\n` +
      `金額：NT$${amount.toLocaleString()}\n` +
      `到期日：${dueDate}\n` +
      `━━━━━━━━━━\n請至系統完成繳費，或傳送「帳單」查詢詳情。`;

    try {
      await client.pushMessage({ to: userData.lineUserId, messages: [cardMessage(text, 'tenant')] });
      logger.info('notifyBillCreated: sent', { billId: event.params.billId, tenantId: bill.tenantId });
    } catch (e) {
      logger.error('notifyBillCreated: push failed', { error: e.message });
    }
  }
);

// ============================================================
// Firestore Trigger: 公告建立推播
// ============================================================

/**
 * notifyAnnouncementCreated — triggered when a new announcement is created
 * Pushes to all tenants of that landlord who have LINE bound
 */
exports.notifyAnnouncementCreated = onDocumentCreated(
  { document: 'announcements/{annoId}', region: 'asia-east1' },
  async (event) => {
    const anno = event.data?.data();
    if (!anno || !anno.landlordId || await platform.isPaused(getFirestore(), anno.landlordId)) return;

    let config;
    try {
      config = await getLineConfig(anno.landlordId);
    } catch (e) {
      logger.warn('notifyAnnouncementCreated: LINE config error', { landlordId: anno.landlordId, error: e.message });
      return;
    }

    const db = getFirestore();
    const client = new line.messagingApi.MessagingApiClient({
      channelAccessToken: config.channelAccessToken,
    });

    // Find all tenants belonging to this landlord who have LINE bound
    const usersSnap = await db.collection('users')
      .where('landlordId', '==', anno.landlordId)
      .where('role', '==', 'tenant')
      .get();

    const title = anno.title || '新公告';
    const body = (anno.content || '').substring(0, 100).replace(/\n/g, ' ');
    const text =
      `📢 社區公告\n━━━━━━━━━━\n【${title}】\n\n${body}${(anno.content||'').length > 100 ? '…' : ''}\n━━━━━━━━━━\n詳細內容請至系統查看，或傳送「公告」查詢最新消息。`;

    let sent = 0;
    for (const doc of usersSnap.docs) {
      const ud = doc.data();
      if (!ud.lineUserId) continue;
      try {
        await client.pushMessage({ to: ud.lineUserId, messages: [cardMessage(text, 'tenant')] });
        sent++;
      } catch (e) {
        logger.warn('notifyAnnouncementCreated: push failed', { uid: doc.id, error: e.message });
      }
    }
    logger.info('notifyAnnouncementCreated: done', { annoId: event.params.annoId, sent });
  }
);

// ============================================================
// Scheduled Function: 每日帳單 & 合約到期提醒 (09:00 台灣時間)
// ============================================================

/**
 * scheduledReminderDaily — runs every day at 09:00 Asia/Taipei
 * Pushes reminders for:
 *   - Bills due in 3 days
 *   - Contracts expiring in 90 days (first notice → sets renewalStatus: 'pending')
 *   - Contracts expiring in 60 days (second notice)
 *   - Contracts expiring in 30 days (final notice)
 *   - 房東端：稅費繳納期限（14/7/3/1 天前與當天）、逾期（每 7 天一次，
 *     最多兩個月）、火險續保與租金補貼到期（30/14/7/1 天前與當天）
 */
exports.scheduledReminderDaily = onSchedule(
  { schedule: '0 9 * * *', timeZone: 'Asia/Taipei', region: 'asia-east1' },
  async () => {
    const db = getFirestore();

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const fmt = (d) => d.toISOString().substring(0, 10);

    const in3  = new Date(today); in3.setDate(in3.getDate() + 3);
    const in30 = new Date(today); in30.setDate(in30.getDate() + 30);
    const in60 = new Date(today); in60.setDate(in60.getDate() + 60);
    const in90 = new Date(today); in90.setDate(in90.getDate() + 90);
    const due3     = fmt(in3);

    // 房東端提醒只在里程碑日推送。每日排程若逐日推，14 天的到期窗會連轟 14 次。
    const daysAhead = (n) => { const d = new Date(today); d.setDate(d.getDate() + n); return fmt(d); };
    const COST_DUE_MILESTONES = [14, 7, 3, 1, 0];
    const FIRE_MILESTONES = [30, 14, 7, 1, 0];
    const SUBSIDY_MILESTONES = [30, 14, 7, 1, 0];
    const costDueDates = COST_DUE_MILESTONES.map(daysAhead);
    const fireEndDates = FIRE_MILESTONES.map(daysAhead);
    const subsidyEndDates = SUBSIDY_MILESTONES.map(daysAhead);
    const expiry30 = fmt(in30);
    const expiry60 = fmt(in60);
    const expiry90 = fmt(in90);
    const todayStr = fmt(today);

    // ── 排程續約自動接續：目前租期走完即把 pendingRenewal 升為正式租期 ──
    // （與前端惰性接續同邏輯的伺服端備援，確保房東未開 App 時租客端也正確切換）
    let promotedRenewals = 0;
    try {
      const pendingSnap = await db.collection('contracts')
        .where('pendingRenewal', '!=', null)
        .get();
      for (const cDoc of pendingSnap.docs) {
        try {
          const result = await promoteRenewal(db, FieldValue, cDoc.id);
          if (result.promoted) promotedRenewals++;
        } catch (e) {
          logger.warn('promote renewal failed', { contractId: cDoc.id, error: e.message });
        }
      }
    } catch (e) {
      logger.warn('scheduledReminderDaily: promote pendingRenewal failed', { error: e.message });
    }

    // 取得所有已設定 LINE Bot 的房東
    const sharedLandlordChannel = await landlordLine.config(db);
    const configsSnap = await db.collection('line_configs').get();
    const configuredLandlords = new Map(configsSnap.docs.map(doc => [doc.id, doc.data()]));
    if (sharedLandlordChannel) {
      const ownerBindings = await db.collection('platform_landlord_line_bindings').listDocuments();
      for (const ref of ownerBindings) if (!configuredLandlords.has(ref.id)) configuredLandlords.set(ref.id, {});
    }
    if (!configuredLandlords.size) {
      logger.info('scheduledReminderDaily: no landlords configured');
      return;
    }

    let totalBills = 0, totalContracts = 0, totalOwnerNotices = 0;

    // ── Helper: push LINE message to tenant ──────────────────
    const pushToTenant = async (client, tenantId, text, label) => {
      if (!tenantId) return;
      const userSnap = await db.collection('users').doc(tenantId).get();
      if (!userSnap.exists) return;
      const ud = userSnap.data();
      if (!ud.lineUserId) return;
      await client.pushMessage({ to: ud.lineUserId, messages: [cardMessage(text, 'tenant')] });
    };

    for (const [landlordId, configData] of configuredLandlords) {
      if (await platform.isPaused(db, landlordId)) continue;
      const client = configData.channelAccessToken ? new line.messagingApi.MessagingApiClient({
        channelAccessToken: configData.channelAccessToken,
      }) : null;

      // ── 帳單：3 天後到期 ──────────────────────────────────
      const billsSnap = client && await db.collection('bills')
        .where('landlordId', '==', landlordId)
        .where('dueDate', '==', due3)
        .where('status', 'in', ['pending', 'overdue'])
        .where('type', '==', 'income')
        .get();

      for (const doc of billsSnap?.docs || []) {
        const bill = doc.data();
        if (!bill.tenantId) continue;
        const userSnap = await db.collection('users').doc(bill.tenantId).get();
        if (!userSnap.exists) continue;
        const ud = userSnap.data();
        if (!ud.lineUserId) continue;

        const amount = billOutstanding(bill);
        if (amount <= 0) continue;
        const name = ud.name || '您';
        const text =
          `⏰ 帳單繳費提醒\n━━━━━━━━━━\n${name}，您有一筆帳單將於 3 天後（${due3}）到期：\n\n` +
          `項目：${bill.description || bill.title || '帳單'}\n` +
          `金額：NT$${amount.toLocaleString()}\n` +
          `━━━━━━━━━━\n請記得按時完成繳費，傳送「帳單」查詢詳情。`;

        try {
          await client.pushMessage({ to: ud.lineUserId, messages: [cardMessage(text, 'tenant')] });
          totalBills++;
        } catch (e) {
          logger.warn('scheduledReminderDaily: bill push failed', { landlordId, billId: doc.id, error: e.message });
        }
      }

      // ── 合約提醒共用查詢函式 ──────────────────────────────
      const sendContractReminder = async (expiryDate, dayLabel, setRenewalPending) => {
        if (!client) return;
        const snap = await db.collection('contracts')
          .where('landlordId', '==', landlordId)
          .where('endDate', '==', expiryDate)
          .where('status', '==', 'active')
          .get();

        for (const cDoc of snap.docs) {
          const c = cDoc.data();
          if (!c.tenantId) continue;

          // 若已回覆，只在 90 天時標記（不重複提醒）
          if (c.renewalStatus === 'confirmed' || c.renewalStatus === 'declined') continue;

          const userSnap = await db.collection('users').doc(c.tenantId).get();
          if (!userSnap.exists) continue;
          const ud = userSnap.data();
          if (!ud.lineUserId) continue;

          const name = ud.name || '您';
          const rent = Number(c.monthlyRent || c.rent || 0);
          const roomLabel = c.roomName || c.roomNumber || '';
          const text =
            `📋 租約到期提醒（${dayLabel}）\n━━━━━━━━━━\n` +
            `${name}，您的租約將於 ${dayLabel} 後到期。\n` +
            `到期日：${expiryDate}\n` +
            (roomLabel ? `房號：${roomLabel}\n` : '') +
            (rent ? `月租金：NT$${rent.toLocaleString()}\n` : '') +
            `━━━━━━━━━━\n請盡早透過 App 回覆是否續租，或聯繫房東確認。`;

          try {
            await client.pushMessage({ to: ud.lineUserId, messages: [cardMessage(text, 'tenant')] });
            totalContracts++;

            // 首次（90天）提醒時，設定 renewalStatus: 'pending'
            if (setRenewalPending && !c.renewalStatus) {
              await db.collection('contracts').doc(cDoc.id).update({ renewalStatus: 'pending' });
            }
          } catch (e) {
            logger.warn('scheduledReminderDaily: contract push failed', {
              landlordId, contractId: cDoc.id, dayLabel, error: e.message
            });
          }
        }
      };

      await sendContractReminder(expiry90, '3 個月', true);
      await sendContractReminder(expiry60, '60 天', false);
      await sendContractReminder(expiry30, '30 天', false);

      // ── 房東端：稅費與火險 ────────────────────────────────
      const ownerTarget = await landlordLine.target(db, landlordId, sharedLandlordChannel, configData);
      if (ownerTarget) {
        const ownerClient = new line.messagingApi.MessagingApiClient({ channelAccessToken: ownerTarget.channelAccessToken });
        const pushToOwner = async (text, label) => {
          try {
            await ownerClient.pushMessage({ to: ownerTarget.lineUserId, messages: [cardMessage(text, 'landlord')] });
            totalOwnerNotices++;
          } catch (e) {
            logger.warn('scheduledReminderDaily: owner push failed', { landlordId, label, error: e.message });
          }
        };

        const dayWord = (dateStr) => {
          const n = Math.round((new Date(`${dateStr}T00:00:00`) - today) / 86400000);
          return n === 0 ? '今天' : `${n} 天後`;
        };

        // 未繳的稅費：到期里程碑，以及逾期後每 7 天一次
        try {
          const costsSnap = await db.collection('property_costs')
            .where('landlordId', '==', landlordId)
            .get();

          for (const cDoc of costsSnap.docs) {
            const c = cDoc.data();
            if (c.paidAt || !c.dueDate) continue;

            const diff = Math.round((new Date(`${c.dueDate}T00:00:00`) - today) / 86400000);
            const isMilestone = costDueDates.includes(c.dueDate);
            // 逾期後每 7 天催一次，但最多催兩個月——再久就不是提醒能解決的事，
            // 不該無限期每週轟炸下去
            const isOverdueTick = diff < 0 && (-diff) % 7 === 0 && (-diff) <= 56;
            if (!isMilestone && !isOverdueTick) continue;

            const amount = Number(c.amount || 0);
            const text = diff < 0
              ? `⚠️ ${c.type}已逾期\n━━━━━━━━━━\n金額：NT$${amount.toLocaleString()}\n` +
                `繳納期限：${c.dueDate}（已逾期 ${-diff} 天）\n━━━━━━━━━━\n請盡快繳納以免加徵滯納金。`
              : `📄 ${c.type}繳納提醒\n━━━━━━━━━━\n金額：NT$${amount.toLocaleString()}\n` +
                `繳納期限：${c.dueDate}（${dayWord(c.dueDate)}）\n━━━━━━━━━━\n繳納後請到「稅費與保險」標記已繳。`;

            await pushToOwner(text, `cost:${cDoc.id}`);
          }
        } catch (e) {
          logger.warn('scheduledReminderDaily: property_costs query failed', { landlordId, error: e.message });
        }

        // 火險續保
        try {
          const propsSnap = await db.collection('properties')
            .where('landlordId', '==', landlordId)
            .get();

          for (const pDoc of propsSnap.docs) {
            const prop = pDoc.data();
            const endDate = prop.fireInsurance && prop.fireInsurance.endDate;
            if (!endDate || !fireEndDates.includes(endDate)) continue;

            const text =
              `🔥 火災保險續保提醒\n━━━━━━━━━━\n建物：${prop.name || '未命名'}\n` +
              `保單迄日：${endDate}（${dayWord(endDate)}）\n` +
              (prop.fireInsurance.insurer ? `保險公司：${prop.fireInsurance.insurer}\n` : '') +
              `━━━━━━━━━━\n續保後請到「房源管理 → 建物」更新保單日期。`;

            await pushToOwner(text, `fire:${pDoc.id}`);
          }
        } catch (e) {
          logger.warn('scheduledReminderDaily: properties query failed', { landlordId, error: e.message });
        }

        // 租金補貼到期：補貼一斷，該門牌的公益出租人資格跟著沒了
        try {
          const tenantsSnap = await db.collection('tenants')
            .where('landlordId', '==', landlordId)
            .get();

          for (const tDoc of tenantsSnap.docs) {
            const t = tDoc.data();
            if (t.status === 'inactive') continue;
            const sub = t.rentSubsidy;
            if (!sub || !sub.hasSubsidy || !sub.to) continue;
            if (!subsidyEndDates.includes(sub.to)) continue;

            const text =
              `🏠 租金補貼即將到期
━━━━━━━━━━
租客：${t.name || ''}${t.room ? `（${t.room}）` : ''}
` +
              `補貼迄日：${sub.to}（${dayWord(sub.to)}）
` +
              `━━━━━━━━━━
補貼中斷後，該門牌可能失去公益出租人資格，連帶影響綜所稅免稅額與房屋稅、地價稅稅率。`;

            await pushToOwner(text, `subsidy:${tDoc.id}`);
          }
        } catch (e) {
          logger.warn('scheduledReminderDaily: tenants subsidy query failed', { landlordId, error: e.message });
        }
      }

      logger.info('scheduledReminderDaily: landlord done', { landlordId, bills: billsSnap.size });
    }

    logger.info('scheduledReminderDaily: complete', {
      date: fmt(today),
      landlords: configsSnap.size,
      billsSent: totalBills,
      contractsSent: totalContracts,
      ownerNoticesSent: totalOwnerNotices,
      promotedRenewals,
    });
  }
);

// ============================================================
// submitRenewalResponse — 租客回覆是否續租，通知房東 LINE
// ============================================================
exports.submitRenewalResponse = onCall(
  { region: 'asia-east1' },
  async (request) => {
    const { HttpsError } = require('firebase-functions/v2/https');
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', '請先登入');

    const { contractId, response, note } = request.data;
    if (!contractId || !['confirmed', 'declined'].includes(response)) {
      throw new HttpsError('invalid-argument', '缺少必要參數');
    }

    const db = getFirestore();
    const contractRef = db.collection('contracts').doc(contractId);
    const contractSnap = await contractRef.get();
    if (!contractSnap.exists) throw new HttpsError('not-found', '合約不存在');

    const c = contractSnap.data();
    if (c.tenantId !== uid) throw new HttpsError('permission-denied', '無操作權限');

    // 更新合約
    await contractRef.update({
      renewalStatus: response,
      renewalNote: note || '',
      renewalRespondedAt: FieldValue.serverTimestamp(),
    });

    // 通知房東 LINE
    try {
      const landlordId = c.landlordId;
      const lineConfigSnap = await db.collection('line_configs').doc(landlordId).get();
      if (lineConfigSnap.exists && lineConfigSnap.data().channelAccessToken) {
        const client = new line.messagingApi.MessagingApiClient({
          channelAccessToken: lineConfigSnap.data().channelAccessToken,
        });
        // 找房東自己的 lineUserId
        const landlordUserSnap = await db.collection('users').doc(landlordId).get();
        if (landlordUserSnap.exists) {
          const lu = landlordUserSnap.data();
          if (lu.lineUserId) {
            const responseLabel = response === 'confirmed' ? '✅ 確認續租' : '❌ 不續租';
            const tenantName = c.tenantName || '租客';
            const roomLabel = c.roomNumber || c.roomName || '';
            const text =
              `📬 租客續約回覆\n━━━━━━━━━━\n` +
              `${tenantName}${roomLabel ? `（${roomLabel}）` : ''}\n` +
              `回覆：${responseLabel}\n` +
              (note ? `備註：${note}\n` : '') +
              `━━━━━━━━━━\n租期：${c.startDate || ''} ~ ${c.endDate || ''}`;
            await client.pushMessage({ to: lu.lineUserId, messages: [cardMessage(text, 'landlord')] });
          }
        }
      }
    } catch (e) {
      logger.warn('submitRenewalResponse: LINE notify failed', { contractId, error: e.message });
    }

    return { success: true };
  }
);

// ============================================================
// notifyTenantRenewal — 房東一鍵續約後，通知租客新租期 LINE
// ============================================================
exports.notifyTenantRenewal = onCall(
  { region: 'asia-east1' },
  async (request) => {
    const { HttpsError } = require('firebase-functions/v2/https');
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', '請先登入');

    const { contractId } = request.data;
    if (!contractId) throw new HttpsError('invalid-argument', '缺少必要參數');

    const db = getFirestore();
    const contractSnap = await db.collection('contracts').doc(contractId).get();
    if (!contractSnap.exists) throw new HttpsError('not-found', '合約不存在');

    const c = contractSnap.data();
    if (c.landlordId !== uid) throw new HttpsError('permission-denied', '無操作權限');

    // 通知租客 LINE（非致命，失敗僅記錄）
    try {
      if (!c.tenantId) return { success: true, notified: false };
      const lineConfigSnap = await db.collection('line_configs').doc(c.landlordId).get();
      if (!lineConfigSnap.exists || !lineConfigSnap.data().channelAccessToken) {
        return { success: true, notified: false };
      }
      const tenantUserSnap = await db.collection('users').doc(c.tenantId).get();
      if (!tenantUserSnap.exists || !tenantUserSnap.data().lineUserId) {
        return { success: true, notified: false };
      }
      const client = new line.messagingApi.MessagingApiClient({
        channelAccessToken: lineConfigSnap.data().channelAccessToken,
      });
      const roomLabel = c.roomNumber || c.roomName || '';
      const text =
        `🔑 租約續約通知\n━━━━━━━━━━\n` +
        `您的租約已完成續約${roomLabel ? `（${roomLabel}）` : ''}\n` +
        `新租期：${c.startDate || ''} ~ ${c.endDate || ''}\n` +
        (c.rent ? `月租金：NT$${Number(c.rent).toLocaleString()}\n` : '') +
        `━━━━━━━━━━\n如有疑問請與房東聯繫。`;
      await client.pushMessage({ to: tenantUserSnap.data().lineUserId, messages: [cardMessage(text, 'tenant')] });
      return { success: true, notified: true };
    } catch (e) {
      logger.warn('notifyTenantRenewal: LINE notify failed', { contractId, error: e.message });
      return { success: true, notified: false };
    }
  }
);

// 評價新增時，自動更新 public_profiles 的 avgRating / reviewCount
exports.onReviewCreated = onDocumentCreated(
  { document: 'reviews/{reviewId}', region: 'asia-east1' },
  async (event) => {
    const data = event.data?.data();
    if (!data?.landlordId || !data?.isVisible) return;

    const db = getFirestore();
    const landlordId = data.landlordId;

    // 重新計算該房東所有可見評價的平均分
    const snap = await db.collection('reviews')
      .where('landlordId', '==', landlordId)
      .where('isVisible', '==', true)
      .get();

    const count = snap.size;
    const avg = count > 0
      ? snap.docs.reduce((sum, d) => sum + (d.data().rating || 0), 0) / count
      : 0;

    await db.collection('public_profiles').doc(landlordId).set({
      avgRating: Math.round(avg * 10) / 10,
      reviewCount: count,
    }, { merge: true });

    logger.info('onReviewCreated: updated public_profiles', { landlordId, avg, count });
  }
);

// ============================================================
// 費用保護機制 (Cost Protection)
// ============================================================

// ── 設定門檻（依需求調整） ──────────────────────────────────
const STORAGE_LIMIT_BYTES = 5 * 1024 * 1024 * 1024;  // 5 GB (免費方案上限)
const STORAGE_WARN_THRESHOLD = 0.8;                    // 80% 時警告
const STORAGE_BLOCK_THRESHOLD = 0.95;                  // 95% 時封鎖新上傳
// ───────────────────────────────────────────────────────────

/** 內部：更新 _system/storageStats，必要時設定封鎖旗標並發 LINE 通知 */
async function _updateStorageStats(deltaBytes) {
  const db = getFirestore();
  const statsRef = db.collection('_system').doc('storageStats');
  const quotaRef = db.collection('_system').doc('quotaControl');

  let newTotal = 0;
  await db.runTransaction(async (t) => {
    const stats = await t.get(statsRef);
    const current = stats.exists ? (stats.data().totalBytes || 0) : 0;
    newTotal = Math.max(0, current + deltaBytes);
    t.set(statsRef, { totalBytes: newTotal, updatedAt: FieldValue.serverTimestamp() }, { merge: true });

    const ratio = newTotal / STORAGE_LIMIT_BYTES;
    if (ratio >= STORAGE_BLOCK_THRESHOLD) {
      t.set(quotaRef, {
        storageBlocked: true,
        blockedAt: FieldValue.serverTimestamp(),
        reason: `Storage ${(ratio * 100).toFixed(1)}% used`,
      }, { merge: true });
    } else {
      // 空間夠用時解除封鎖
      t.set(quotaRef, { storageBlocked: false }, { merge: true });
    }
  });

  const ratio = newTotal / STORAGE_LIMIT_BYTES;
  const totalMB = (newTotal / 1024 / 1024).toFixed(1);
  const percent = (ratio * 100).toFixed(1);
  logger.info('Storage stats updated', { totalMB, percent });

  // 超過警告門檻時，推播 LINE 通知給所有房東
  if (ratio >= STORAGE_WARN_THRESHOLD) {
    const isBlocked = ratio >= STORAGE_BLOCK_THRESHOLD;
    const icon = isBlocked ? '🚫' : '⚠️';
    const statusText = isBlocked
      ? `已達 ${percent}%，新上傳已自動封鎖！`
      : `已達 ${percent}%，即將到達上限`;
    const msg = `${icon} Firebase Storage 費用警告\n━━━━━━━━━━\n目前使用：${totalMB} MB\n上限：${(STORAGE_LIMIT_BYTES / 1024 / 1024).toFixed(0)} MB\n狀態：${statusText}\n\n請至 Firebase Console 確認用量。`;

    const configsSnap = await getFirestore().collection('line_configs').get();
    for (const doc of configsSnap.docs) {
      const cfg = doc.data();
      if (await platform.isPaused(getFirestore(), doc.id)) continue;
      if (!cfg.channelAccessToken || !cfg.landlordId) continue;
      try {
        const client = new line.messagingApi.MessagingApiClient({ channelAccessToken: cfg.channelAccessToken });
        await client.pushMessage({ to: cfg.landlordId, messages: [cardMessage(msg, 'landlord')] });
      } catch (e) {
        logger.warn('Cost alert LINE push failed', { landlordId: doc.id, error: e.message });
      }
    }
  }
}

/**
 * 追蹤 Storage 上傳：計算已用空間
 */
exports.trackStorageOnUpload = onObjectFinalized({ region: 'us-east1' }, async (event) => {
  const fileSize = parseInt(event.data.size || '0', 10);
  if (!fileSize) return;
  logger.info('File uploaded', { name: event.data.name, sizeBytes: fileSize });
  await _updateStorageStats(fileSize);
});

/**
 * 追蹤 Storage 刪除：釋放已用空間
 */
exports.trackStorageOnDelete = onObjectDeleted({ region: 'us-east1' }, async (event) => {
  const fileSize = parseInt(event.data.size || '0', 10);
  if (!fileSize) return;
  logger.info('File deleted', { name: event.data.name, sizeBytes: fileSize });
  await _updateStorageStats(-fileSize);
});

/**
 * GCP Budget Alert 接收 (Pub/Sub topic: "budget-alerts")
 * 設定步驟：GCP Console → Billing → Budgets → 新增 budget → Pub/Sub notifications
 * Topic 名稱設為 "budget-alerts"
 */
exports.budgetAlert = onMessagePublished(
  { topic: 'budget-alerts', region: 'asia-east1' },
  async (event) => {
    const budgetData = event.data.message.json || {};
    const costUnits = Number(budgetData.costAmount?.units || 0);
    const budgetUnits = Number(budgetData.budgetAmount?.units || 0);
    const alertThreshold = Number(budgetData.alertThresholdExceeded || 0);

    logger.warn('GCP Budget alert received', { costUnits, budgetUnits, alertThreshold });

    const db = getFirestore();
    await db.collection('_system').doc('budgetAlerts').set({
      lastAlert: FieldValue.serverTimestamp(),
      costUnits,
      budgetUnits,
      alertThreshold,
    }, { merge: true });

    // 超過 90% 預算時封鎖 Storage
    if (alertThreshold >= 0.9) {
      await db.collection('_system').doc('quotaControl').set({
        storageBlocked: true,
        blockedAt: FieldValue.serverTimestamp(),
        reason: `GCP budget ${(alertThreshold * 100).toFixed(0)}%: $${costUnits} / $${budgetUnits}`,
      }, { merge: true });
      logger.error('Budget threshold exceeded! Storage blocked.', { costUnits, budgetUnits });

      // 推播緊急通知
      const msg = `🚨 Firebase 費用緊急警告！\n━━━━━━━━━━\n目前費用：$${costUnits}\n預算上限：$${budgetUnits}\n已達：${(alertThreshold * 100).toFixed(0)}%\n\n⛔ Storage 上傳已自動停用，請盡速至 GCP Console 確認！`;
      const configsSnap = await db.collection('line_configs').get();
      for (const doc of configsSnap.docs) {
        const cfg = doc.data();
      if (await platform.isPaused(getFirestore(), doc.id)) continue;
        if (!cfg.channelAccessToken || !cfg.landlordId) continue;
        try {
          const client = new line.messagingApi.MessagingApiClient({ channelAccessToken: cfg.channelAccessToken });
          await client.pushMessage({ to: cfg.landlordId, messages: [cardMessage(msg, 'landlord')] });
        } catch (e) {
          logger.warn('Budget alert LINE push failed', { landlordId: doc.id, error: e.message });
        }
      }
    }
  }
);

/**
 * 每日使用量報告 (每天早上 9:00 台灣時間)
 * 超過 80% 時主動推播 LINE 通知
 */
exports.dailyUsageCheck = onSchedule(
  { schedule: 'every day 09:00', timeZone: 'Asia/Taipei', region: 'asia-east1' },
  async () => {
    const db = getFirestore();
    const [statsSnap, quotaSnap, budgetSnap] = await Promise.all([
      db.collection('_system').doc('storageStats').get(),
      db.collection('_system').doc('quotaControl').get(),
      db.collection('_system').doc('budgetAlerts').get(),
    ]);

    const totalBytes = statsSnap.exists ? (statsSnap.data().totalBytes || 0) : 0;
    const isBlocked = quotaSnap.exists ? (quotaSnap.data().storageBlocked || false) : false;
    const budgetInfo = budgetSnap.exists ? budgetSnap.data() : null;

    const totalMB = (totalBytes / 1024 / 1024).toFixed(1);
    const limitMB = (STORAGE_LIMIT_BYTES / 1024 / 1024).toFixed(0);
    const percent = (totalBytes / STORAGE_LIMIT_BYTES * 100).toFixed(1);
    const today = new Date().toISOString().split('T')[0];

    logger.info('Daily usage report', { today, totalMB, limitMB, percent, isBlocked });

    await db.collection('_system').doc('dailyReport').set({
      date: today,
      storageBytes: totalBytes,
      storageMB: parseFloat(totalMB),
      storagePercent: parseFloat(percent),
      isBlocked,
      updatedAt: FieldValue.serverTimestamp(),
    });

    // 超過警告門檻才推播（避免每天騷擾）
    const ratio = totalBytes / STORAGE_LIMIT_BYTES;
    if (ratio >= STORAGE_WARN_THRESHOLD) {
      const icon = isBlocked ? '🚫' : '⚠️';
      let msg = `${icon} [每日報告] Firebase Storage\n━━━━━━━━━━\n日期：${today}\n使用量：${totalMB} MB / ${limitMB} MB\n佔比：${percent}%\n狀態：${isBlocked ? '上傳已封鎖' : '正常（接近上限）'}`;
      if (budgetInfo?.costUnits) {
        msg += `\n\nGCP 本月費用：$${budgetInfo.costUnits}`;
      }
      msg += '\n\n請至 Firebase Console 確認用量。';

      const configsSnap = await db.collection('line_configs').get();
      for (const doc of configsSnap.docs) {
        const cfg = doc.data();
      if (await platform.isPaused(getFirestore(), doc.id)) continue;
        if (!cfg.channelAccessToken || !cfg.landlordId) continue;
        try {
          const client = new line.messagingApi.MessagingApiClient({ channelAccessToken: cfg.channelAccessToken });
          await client.pushMessage({ to: cfg.landlordId, messages: [cardMessage(msg, 'landlord')] });
        } catch (e) {
          logger.warn('Daily report LINE push failed', { landlordId: doc.id, error: e.message });
        }
      }
    }
  }
);

// ─── createTenantAccount ───────────────────────────────────────────────────
// 由房東呼叫：以手機號碼 + 身分證號為租客建立 Firebase Auth 帳號
exports.createTenantAccount = onCall({ region: 'asia-east1' }, async (request) => {
  if (!request.auth) throw new Error('Unauthenticated');

  const db = getFirestore();
  const callerUid = request.auth.uid;
  const callerDoc = await db.collection('users').doc(callerUid).get();
  if (!callerDoc.exists) throw new Error('Caller not found');
  const callerRole = callerDoc.data().role;
  if (callerRole !== 'landlord' && callerRole !== 'admin') throw new Error('Permission denied');

  const { phone, idNumber, tenantDocId, name } = request.data;
  if (!phone || !idNumber || !tenantDocId) throw new Error('Missing required fields');

  const email = `${phone}@tenant.myrental`;

  try {
    let userRecord;
    try {
      userRecord = await getAuth().getUserByEmail(email);
    } catch (_) {
      userRecord = await getAuth().createUser({ email, password: idNumber, displayName: name || phone });
    }

    await db.collection('tenants').doc(tenantDocId).update({ uid: userRecord.uid });

    await db.collection('users').doc(userRecord.uid).set({
      uid: userRecord.uid,
      email,
      name: name || '',
      phone,
      role: 'tenant',
      // 租客端要靠這欄反查房東（聯絡資訊、LINE Bot ID）。原本未寫入，
      // 只有走匯入流程的租客才被補上，從租客列表補建帳號的會缺。
      landlordId: callerUid,
      isLandlordCreated: true,
      createdAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    logger.info('createTenantAccount: success', { phone, tenantDocId, uid: userRecord.uid });
    return { success: true, uid: userRecord.uid };
  } catch (e) {
    logger.error('createTenantAccount error', e);
    throw new Error(e.message);
  }
});

// ─── scheduledPurgeInspectionOriginals ─────────────────────────────────────
// 每天 04:10 清理點交照片的高解析備查檔。
//
// 保留規則：退租結清後滿兩年才刪原檔，縮圖永久保留。
// 判斷依據是 tenants.moveOutSummary.moveOutDate（退租儀寫入），而不是檔案本身
// 的年齡——Storage 的 lifecycle 規則只認得物件建立時間，不知道哪天結清，
// 長租十年的租客入住照會在住到第二年時就被誤刪。
const INSPECTION_ORIG_RETENTION_YEARS = 2;

exports.scheduledPurgeInspectionOriginals = onSchedule(
  { schedule: '10 4 * * *', timeZone: 'Asia/Taipei', region: 'asia-east1' },
  async () => {
    const db = getFirestore();
    const bucket = getStorage().bucket();

    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - INSPECTION_ORIG_RETENTION_YEARS);

    let scanned = 0;
    let purged = 0;

    const tenants = await db.collection('tenants').where('isHistorical', '==', true).get();

    for (const t of tenants.docs) {
      const moveOutDate = t.data()?.moveOutSummary?.moveOutDate;
      if (!moveOutDate) continue;
      const settled = new Date(moveOutDate);
      if (isNaN(settled.getTime()) || settled > cutoff) continue;

      const insps = await db.collection('inspections').where('tenantDocId', '==', t.id).get();
      for (const d of insps.docs) {
        scanned++;
        const data = d.data();
        if (data.origPurgedAt) continue;
        const items = Array.isArray(data.items) ? data.items : [];
        const hasOrig = items.some(i => (i.photos || []).some(p => p.origUrl));
        if (!hasOrig) continue;

        try {
          // 只刪 orig/ 目錄；thumb/ 保持不動
          await bucket.deleteFiles({ prefix: `inspections/${d.id}/orig/` });
        } catch (e) {
          logger.warn('purgeInspectionOriginals: delete failed', { inspectionId: d.id, error: e.message });
          continue;
        }

        const stripped = items.map(i => ({
          ...i,
          photos: (i.photos || []).map(p => {
            const { origUrl, ...rest } = p;
            return rest;
          }),
        }));
        await d.ref.update({
          items: stripped,
          origPurgedAt: FieldValue.serverTimestamp(),
        });
        purged++;
      }
    }

    logger.info('purgeInspectionOriginals: done', { scanned, purged, cutoff: cutoff.toISOString() });
  },
);

// ─── createActivationLink ──────────────────────────────────────────────────
// 房東為某位租客產生一次性啟用連結。
//
// 連結本身不含帳密：只帶一組隨機碼，兌換時還要租客輸入身分證號確認身分。
// 連結證明「這是房東發的」，身分證證明「你是本人」，兩者缺一不可。
exports.createActivationLink = onCall({ region: 'asia-east1' }, async (request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  if (!request.auth) throw new HttpsError('unauthenticated', '請先登入');

  const db = getFirestore();
  const callerUid = request.auth.uid;
  const callerDoc = await db.collection('users').doc(callerUid).get();
  const callerRole = callerDoc.exists ? callerDoc.data().role : null;
  if (callerRole !== 'landlord' && callerRole !== 'admin') {
    throw new HttpsError('permission-denied', '僅房東可產生啟用連結');
  }

  const { tenantDocId, origin } = request.data || {};
  if (!tenantDocId) throw new HttpsError('invalid-argument', '缺少租客');

  const tenantSnap = await db.collection('tenants').doc(tenantDocId).get();
  if (!tenantSnap.exists) throw new HttpsError('not-found', '租客不存在');
  const tenant = tenantSnap.data();

  // 租戶隔離：只能為自己的租客產生連結
  if (tenant.landlordId !== callerUid && callerRole !== 'admin') {
    throw new HttpsError('permission-denied', '無權操作此租客');
  }
  if (!tenant.uid) throw new HttpsError('failed-precondition', '此租客尚未建立登入帳號');
  if (!tenant.idNumber) throw new HttpsError('failed-precondition', '此租客沒有證件號碼，無法驗證身分');

  // 舊的未使用連結一律作廢，避免同時存在多把鑰匙
  const oldSnap = await db.collection('tenant_activations')
    .where('tenantDocId', '==', tenantDocId)
    .where('usedAt', '==', null)
    .get();
  await Promise.all(oldSnap.docs.map(d => d.ref.delete()));

  const code = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
  const expireAt = Date.now() + ACTIVATION_TTL_DAYS * 24 * 60 * 60 * 1000;

  await db.collection('tenant_activations').doc(code).set({
    tenantDocId,
    uid: tenant.uid,
    landlordId: tenant.landlordId,
    expireAt,
    usedAt: null,
    createdAt: FieldValue.serverTimestamp(),
  });

  const base = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  logger.info('createActivationLink', { callerUid, tenantDocId });
  return { code, url: `${base}/activate/${code}`, expireAt, expireDays: ACTIVATION_TTL_DAYS };
});

// ─── activateTenant ────────────────────────────────────────────────────────
// 租客以連結 + 身分證號兌換登入。免登入呼叫（本來就是為了讓還沒登入的人進來）。
//
// 回傳 custom token 而非帳密：連結裡永遠不會出現密碼，租客也不必手動輸入帳號。
exports.activateTenant = onCall({ region: 'asia-east1' }, async (request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  const db = getFirestore();

  const { code, idNumber } = request.data || {};
  if (!code) throw new HttpsError('invalid-argument', '缺少啟用碼');

  const ref = db.collection('tenant_activations').doc(String(code));
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', '連結無效');

  const act = snap.data();
  if (await platform.isPaused(db, act.landlordId)) throw new HttpsError('failed-precondition', '房東服務已暫停');
  if (act.usedAt) throw new HttpsError('failed-precondition', '此連結已使用過');
  if (act.expireAt && Date.now() > act.expireAt) {
    throw new HttpsError('deadline-exceeded', '連結已過期');
  }

  const tenantSnap = await db.collection('tenants').doc(act.tenantDocId).get();
  if (!tenantSnap.exists) throw new HttpsError('not-found', '租客資料已不存在');
  const tenant = tenantSnap.data();

  // 只帶 code 時回傳姓名供畫面顯示「嗨 ○○○」，不洩漏其他個資
  if (!idNumber) {
    return { ok: true, needIdNumber: true, name: tenant.name || '' };
  }

  const expected = String(tenant.idNumber || '').trim().toUpperCase();
  const given = String(idNumber).trim().toUpperCase();
  if (!expected || expected !== given) {
    throw new HttpsError('permission-denied', '證件號碼不符');
  }

  const token = await getAuth().createCustomToken(act.uid);
  await ref.update({ usedAt: FieldValue.serverTimestamp() });

  logger.info('activateTenant: success', { tenantDocId: act.tenantDocId, uid: act.uid });
  return { ok: true, token, name: tenant.name || '' };
});

// ─── 遠端簽約（一次性簽署連結） ─────────────────────────────────────────────
// 流程：房東建立 signed_contracts(status=awaiting_tenant) → createContractSignLink 發連結
//   → 租客免登入開 /sign/:code，以證件號碼驗證後 getContractForSigning 取合約
//   → submitContractSignature 寫入租客簽名、status=awaiting_landlord、通知房東
//   → 房東於合約記錄核對、簽名後 status=signed 才生效。
// 連結碼存在 contract_sign_links（前端不可讀寫），與租客啟用連結同一套模式。
const SIGN_LINK_TTL_DAYS = 7;
const SIGN_LINK_MAX_ATTEMPTS = 5;
// 合約預覽需要的欄位（含凍結的範本骨架，租客看到的就是要簽的版本）；房東 uid 等內部欄位不外流
const SIGNING_FIELDS = [
  'roomNo', 'address', 'tenant', 'tenantId', 'tenantPhone', 'landlord', 'landlordId', 'landlordPhone',
  'rentfee', 'deposit', 'duration', 'startDate', 'endDate', 'today', 'paymentFrequency', 'paymentDay',
  'feeWater', 'feeElectricity', 'feeElectricityNote', 'feeGas', 'feeInternet', 'feeManagement', 'customArticle21',
  'templateHtml', 'contractTerms', 'waterFeeText', 'landlordAddress', 'tenantAddress', 'tenantMailAddress',
  'guarantor', 'guarantorId', 'guarantorAddress', 'guarantorMailAddress', 'guarantorPhone',
  'tenantEmail', 'emergencyContact',
  'bankCode', 'bankAccount', 'bankAccountName',
];
const normId = v => String(v || '').trim().toUpperCase();

exports.createContractSignLink = onCall({ region: 'asia-east1' }, async (request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  if (!request.auth) throw new HttpsError('unauthenticated', '請先登入');

  const db = getFirestore();
  const callerUid = request.auth.uid;
  const callerDoc = await db.collection('users').doc(callerUid).get();
  const callerRole = callerDoc.exists ? callerDoc.data().role : null;
  if (callerRole !== 'landlord' && callerRole !== 'admin') {
    throw new HttpsError('permission-denied', '僅房東可產生簽署連結');
  }

  const { contractId, origin } = request.data || {};
  if (!contractId) throw new HttpsError('invalid-argument', '缺少合約');

  const contractSnap = await db.collection('signed_contracts').doc(String(contractId)).get();
  if (!contractSnap.exists) throw new HttpsError('not-found', '合約不存在');
  const c = contractSnap.data();
  if (await platform.isPaused(db, c.landlordUid)) throw new HttpsError('failed-precondition', '房東服務已暫停');
  if (c.landlordUid !== callerUid && callerRole !== 'admin') {
    throw new HttpsError('permission-denied', '無權操作此合約');
  }
  if (c.status !== 'awaiting_tenant') throw new HttpsError('failed-precondition', '此合約目前不需要租客簽名');
  if (!normId(c.tenantId)) throw new HttpsError('failed-precondition', '合約缺少承租人證件號碼，無法驗證身分');

  // 同一份合約只留一把有效的鑰匙
  const oldSnap = await db.collection('contract_sign_links')
    .where('contractId', '==', contractSnap.id)
    .where('usedAt', '==', null)
    .get();
  await Promise.all(oldSnap.docs.map(d => d.ref.delete()));

  const code = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '');
  const expireAt = Date.now() + SIGN_LINK_TTL_DAYS * 24 * 60 * 60 * 1000;
  await db.collection('contract_sign_links').doc(code).set({
    contractId: contractSnap.id,
    landlordId: c.landlordUid,
    expireAt,
    usedAt: null,
    failedAttempts: 0,
    createdAt: FieldValue.serverTimestamp(),
  });
  await contractSnap.ref.update({ signLinkSentAt: FieldValue.serverTimestamp() });

  const base = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  logger.info('createContractSignLink', { callerUid, contractId: contractSnap.id });
  return { code, url: `${base}/sign/${code}`, expireAt, expireDays: SIGN_LINK_TTL_DAYS };
});

// 驗證連結與證件號碼；兩支兌換函式共用。證件號碼錯太多次連結直接作廢，避免被暴力猜測
async function verifySignLink(db, code, idNumber) {
  const { HttpsError } = require('firebase-functions/v2/https');
  if (!code) throw new HttpsError('invalid-argument', '缺少簽署碼');
  const linkRef = db.collection('contract_sign_links').doc(String(code));
  const linkSnap = await linkRef.get();
  if (!linkSnap.exists) throw new HttpsError('not-found', '連結無效');
  const link = linkSnap.data();
  if (link.usedAt) throw new HttpsError('failed-precondition', '此連結已使用過');
  if (link.expireAt && Date.now() > link.expireAt) throw new HttpsError('deadline-exceeded', '連結已過期');
  if ((link.failedAttempts || 0) >= SIGN_LINK_MAX_ATTEMPTS) {
    throw new HttpsError('resource-exhausted', '驗證失敗次數過多');
  }

  const contractRef = db.collection('signed_contracts').doc(link.contractId);
  const contractSnap = await contractRef.get();
  if (!contractSnap.exists) throw new HttpsError('not-found', '合約已不存在');
  const c = contractSnap.data();
  if (c.status !== 'awaiting_tenant') throw new HttpsError('failed-precondition', '此合約已完成簽名');
  if (await platform.isPaused(db, c.landlordUid)) throw new HttpsError('failed-precondition', '房東服務已暫停');

  if (idNumber === undefined) return { linkRef, contractRef, c, verified: false };
  if (!normId(idNumber) || normId(idNumber) !== normId(c.tenantId)) {
    await linkRef.update({ failedAttempts: FieldValue.increment(1) });
    throw new HttpsError('permission-denied', '證件號碼不符');
  }
  return { linkRef, contractRef, c, verified: true };
}

// 免登入。只帶 code 時僅回姓名供稱呼；證件號碼相符才回合約內容
exports.getContractForSigning = onCall({ region: 'asia-east1' }, async (request) => {
  const db = getFirestore();
  const { code, idNumber } = request.data || {};
  const { c, verified } = await verifySignLink(db, code, idNumber);
  if (!verified) return { ok: true, needIdNumber: true, name: c.tenant || '' };

  const contract = {};
  for (const k of SIGNING_FIELDS) if (c[k] !== undefined) contract[k] = c[k];
  return { ok: true, name: c.tenant || '', contract, tenantDetailsVersion: 1 };
});

exports.submitContractSignature = onCall({ region: 'asia-east1' }, async (request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  const db = getFirestore();
  const { code, idNumber, signature, tenantDetails } = request.data || {};
  if (typeof signature !== 'string' || !signature.startsWith('data:image/png;base64,')) {
    throw new HttpsError('invalid-argument', '簽名格式錯誤');
  }
  if (signature.length > 600 * 1024) throw new HttpsError('invalid-argument', '簽名檔過大');

  const { linkRef, contractRef, c } = await verifySignLink(db, code, idNumber ?? '');

  const { saveTenantSignature } = await import('./signing/submission.mjs');
  await saveTenantSignature(db, FieldValue, { linkRef, contractRef, serviceStateRef: db.collection('platform_accounts').doc(c.landlordUid) }, { signature, tenantDetails });

  try {
    const channel = await landlordLine.config(db);
    const legacy = channel ? null : await getLineConfig(c.landlordUid);
    const ownerTarget = await landlordLine.target(db, c.landlordUid, channel, legacy);
    if (ownerTarget) {
      const client = new line.messagingApi.MessagingApiClient({ channelAccessToken: ownerTarget.channelAccessToken });
      const text =
        `✍️ 租客已完成合約簽名\n━━━━━━━━━━\n` +
        `${c.tenant || '租客'}${c.roomNo ? `（${c.roomNo}）` : ''}\n` +
        `租期：${c.startDate || ''} ~ ${c.endDate || ''}\n` +
        `━━━━━━━━━━\n請至「電子合約 → 合約記錄」核對並簽名，合約才會正式生效。`;
      await client.pushMessage({ to: ownerTarget.lineUserId, messages: [cardMessage(text, 'landlord')] });
    }
  } catch (e) {
    logger.warn('submitContractSignature: LINE notify failed', { contractId: contractRef.id, error: e.message });
  }

  logger.info('submitContractSignature: success', { contractId: contractRef.id });
  return { ok: true };
});

// ─── getTenantAccountStatus ────────────────────────────────────────────────
// 房東查詢自己所有租客的登入帳號狀態。
//
// 刻意**不接受前端傳入 uid** —— 由伺服端自行撈出呼叫者名下的租客，
// 否則房東可以塞任意 uid 進來探測他人帳號是否存在、何時登入。
//
// 登入時間只有 Firebase Auth 有（前端拿不到），故必須走 Admin SDK；
// 這也讓既有帳號的歷史狀態能被追溯，不必等他們下次登入才有資料。
exports.getTenantAccountStatus = onCall({ region: 'asia-east1' }, async (request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  if (!request.auth) throw new HttpsError('unauthenticated', '請先登入');

  const db = getFirestore();
  const callerUid = request.auth.uid;
  const callerDoc = await db.collection('users').doc(callerUid).get();
  const callerRole = callerDoc.exists ? callerDoc.data().role : null;
  if (callerRole !== 'landlord' && callerRole !== 'admin') {
    throw new HttpsError('permission-denied', '僅房東可查詢');
  }

  const tenantsSnap = await db.collection('tenants')
    .where('landlordId', '==', callerUid)
    .get();

  const uids = [...new Set(
    tenantsSnap.docs.map(d => d.data().uid).filter(Boolean)
  )];
  if (uids.length === 0) return { statuses: {} };

  const statuses = {};

  // getUsers 單次上限 100 筆
  for (let i = 0; i < uids.length; i += 100) {
    const chunk = uids.slice(i, i + 100);
    const result = await getAuth().getUsers(chunk.map(uid => ({ uid })));

    result.users.forEach(u => {
      statuses[u.uid] = {
        exists: true,
        // 從未登入時 Auth 回空字串，統一轉 null 讓前端只需判斷有無
        lastSignInAt: u.metadata.lastSignInTime || null,
        createdAt: u.metadata.creationTime || null,
        disabled: !!u.disabled,
        lineBound: false,
      };
    });
    // 找不到的代表 tenants.uid 指向已刪除的 Auth 帳號（孤兒）
    result.notFound.forEach(id => {
      statuses[id.uid] = {
        exists: false, lastSignInAt: null, createdAt: null, disabled: false, lineBound: false,
      };
    });
  }

  // LINE 綁定狀態存在 users 文件，與 Auth 無關，另外補上
  const userDocs = await Promise.all(
    uids.map(uid => db.collection('users').doc(uid).get())
  );
  userDocs.forEach(d => {
    if (d.exists && statuses[d.id]) statuses[d.id].lineBound = !!d.data().lineUserId;
  });

  logger.info('getTenantAccountStatus', { callerUid, count: uids.length });
  return { statuses };
});

// ─── resetTenantPassword ───────────────────────────────────────────────────
// 由 Admin 呼叫：強制重設指定租客的密碼
exports.resetTenantPassword = onCall({ region: 'asia-east1' }, async (request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  if (!request.auth) throw new HttpsError('unauthenticated', '請先登入');

  const db = getFirestore();
  const callerUid = request.auth.uid;
  const callerDoc = await db.collection('users').doc(callerUid).get();
  const callerRole = callerDoc.exists ? callerDoc.data().role : null;
  if (callerRole !== 'landlord' && callerRole !== 'admin') {
    throw new HttpsError('permission-denied', '無權限');
  }

  const { uid, newPassword } = request.data || {};
  if (!uid || !newPassword) throw new HttpsError('invalid-argument', '缺少必要參數');
  if (String(newPassword).length < 6) throw new HttpsError('invalid-argument', '密碼至少需要 6 個字元');

  // 租戶隔離：房東只能重設自己租客的密碼。
  // 原本僅檢查 role==='admin' 而完全沒有此驗證，一旦開放給房東，
  // 任一房東都能重設任何人的密碼。
  if (callerRole === 'landlord') {
    const owned = await db.collection('tenants')
      .where('landlordId', '==', callerUid)
      .where('uid', '==', uid)
      .limit(1)
      .get();
    if (owned.empty) throw new HttpsError('permission-denied', '此租客不屬於你');
  }

  try {
    await getAuth().updateUser(uid, { password: newPassword });
    logger.info('resetTenantPassword: success', { targetUid: uid, callerUid });
    return { success: true };
  } catch (e) {
    logger.error('resetTenantPassword error', e);
    throw new HttpsError('internal', e.message);
  }
});

// ─── setTenantAccountDisabled ──────────────────────────────────────────────
// 停用／恢復租客登入帳號。退租後停用即可，資料全部保留。
exports.setTenantAccountDisabled = onCall({ region: 'asia-east1' }, async (request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  if (!request.auth) throw new HttpsError('unauthenticated', '請先登入');

  const db = getFirestore();
  const callerUid = request.auth.uid;
  const callerDoc = await db.collection('users').doc(callerUid).get();
  const callerRole = callerDoc.exists ? callerDoc.data().role : null;
  if (callerRole !== 'landlord' && callerRole !== 'admin') {
    throw new HttpsError('permission-denied', '無權限');
  }

  const { uid, disabled } = request.data || {};
  if (!uid || typeof disabled !== 'boolean') throw new HttpsError('invalid-argument', '缺少必要參數');

  if (callerRole === 'landlord') {
    const owned = await db.collection('tenants')
      .where('landlordId', '==', callerUid)
      .where('uid', '==', uid)
      .limit(1)
      .get();
    if (owned.empty) throw new HttpsError('permission-denied', '此租客不屬於你');
  }

  await getAuth().updateUser(uid, { disabled });
  logger.info('setTenantAccountDisabled', { targetUid: uid, disabled, callerUid });
  return { success: true };
});

// ─── purgeData ─────────────────────────────────────────────────────────────
// 級聯刪除：單一租客，或所有標記為測試的資料。
//
// preview 與 execute 跑同一段掃描，預覽數字才保證等於實際刪除量。
// 刪除 Auth 帳號本來就只能走 Admin SDK，索性整個級聯都放伺服端，
// 前端中途斷線也不會留下半殘狀態。
exports.purgeData = onCall({ region: 'asia-east1' }, async (request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  if (!request.auth) throw new HttpsError('unauthenticated', '請先登入');

  const db = getFirestore();
  const callerUid = request.auth.uid;
  const callerDoc = await db.collection('users').doc(callerUid).get();
  const callerRole = callerDoc.exists ? callerDoc.data().role : null;
  if (callerRole !== 'landlord' && callerRole !== 'admin') {
    throw new HttpsError('permission-denied', '無權限');
  }

  const { mode, scope, tenantDocId } = request.data || {};
  if (scope === 'test' && process.env.FUNCTIONS_EMULATOR !== 'true') {
    throw new HttpsError('permission-denied', '測試資料清除僅限本機模擬器');
  }
  if (mode !== 'preview' && mode !== 'execute') {
    throw new HttpsError('invalid-argument', 'mode 必須是 preview 或 execute');
  }
  if (scope !== 'tenant' && scope !== 'test') {
    throw new HttpsError('invalid-argument', 'scope 必須是 tenant 或 test');
  }

  const plan = [];
  const seen = new Set();
  const add = (coll, id, why) => {
    const key = `${coll}/${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    plan.push({ coll, id, why });
  };

  const scanEq = async (coll, field, values, why) => {
    for (const v of values) {
      if (!v) continue;
      try {
        const snap = await db.collection(coll).where(field, '==', v).get();
        snap.forEach(d => add(coll, d.id, why));
      } catch (e) {
        logger.warn('purgeData scan failed', { coll, field, error: e.message });
      }
    }
  };

  // ── 決定目標 ──
  const tenantDocs = [];
  const roomDocs = [];
  const propertyDocs = [];

  const ownedBy = (data) => data.landlordId === callerUid || callerRole === 'admin';

  if (scope === 'tenant') {
    if (!tenantDocId) throw new HttpsError('invalid-argument', '缺少租客');
    const d = await db.collection('tenants').doc(tenantDocId).get();
    if (!d.exists) throw new HttpsError('not-found', '租客不存在');
    if (!ownedBy(d.data())) throw new HttpsError('permission-denied', '此租客不屬於你');
    tenantDocs.push(d);
  } else {
    const [t, r, pr] = await Promise.all([
      db.collection('tenants').where('landlordId', '==', callerUid).where('isTest', '==', true).get(),
      db.collection('rooms').where('landlordId', '==', callerUid).where('isTest', '==', true).get(),
      db.collection('properties').where('landlordId', '==', callerUid).where('isTest', '==', true).get(),
    ]);
    t.forEach(d => tenantDocs.push(d));
    r.forEach(d => roomDocs.push(d));
    pr.forEach(d => propertyDocs.push(d));
  }

  const tenantIds = tenantDocs.map(d => d.id);
  const tenantUids = tenantDocs.map(d => d.data().uid).filter(Boolean);
  const roomIds = roomDocs.map(d => d.id);
  const roomNames = roomDocs.map(d => d.data().name).filter(Boolean);

  tenantDocs.forEach(d => add('tenants', d.id, `租客 ${d.data().name || ''}`));
  roomDocs.forEach(d => add('rooms', d.id, `房間 ${d.data().name || ''}`));
  propertyDocs.forEach(d => add('properties', d.id, `建物 ${d.data().name || ''}`));

  // ── 關聯資料 ──
  await scanEq('bills', 'relatedTenantDocId', tenantIds, '帳單');
  await scanEq('bills', 'tenantId', tenantUids, '帳單');
  await scanEq('contracts', 'tenantDocId', tenantIds, '合約');
  await scanEq('contracts', 'tenantId', tenantUids, '合約');
  await scanEq('signed_contracts', 'tenantId', tenantUids, '簽署合約');
  await scanEq('repair_requests', 'tenantId', tenantUids, '報修');
  await scanEq('messages', 'tenantId', tenantUids, '訊息');
  await scanEq('payment_proofs', 'tenantId', tenantUids, '付款證明');
  await scanEq('reviews', 'tenantId', tenantUids, '評價');
  await scanEq('meter_readings', 'roomId', roomIds, '抄表紀錄');
  await scanEq('meter_readings', 'roomName', roomNames, '抄表紀錄');
  await scanEq('tenant_activations', 'tenantDocId', tenantIds, '啟用連結');
  await scanEq('line_bindings', 'uid', tenantUids, 'LINE 綁定碼');
  tenantUids.forEach(uid => add('users', uid, '租客帳號資料'));

  const summary = plan.reduce((m, i) => { m[i.coll] = (m[i.coll] || 0) + 1; return m; }, {});

  if (mode === 'preview') {
    return {
      mode: 'preview',
      items: plan,
      summary,
      authAccounts: tenantUids.length,
      total: plan.length,
    };
  }

  // ── 執行 ──
  let deleted = 0;
  for (let i = 0; i < plan.length; i += 400) {
    const batch = db.batch();
    plan.slice(i, i + 400).forEach(x => batch.delete(db.collection(x.coll).doc(x.id)));
    await batch.commit();
    deleted += Math.min(400, plan.length - i);
  }

  let authDeleted = 0;
  for (const uid of tenantUids) {
    try { await getAuth().deleteUser(uid); authDeleted++; }
    catch (e) { logger.warn('purgeData: delete auth failed', { uid, error: e.message }); }
  }

  logger.info('purgeData: executed', { callerUid, scope, deleted, authDeleted });
  return { mode: 'execute', deleted, authDeleted, summary, total: plan.length };
});

// ─── bindLandlordByCode / unbindLandlord ───────────────────────────────────
// 租客綁定房東。
//
// 原本是租客在前端直接 updateDoc(users/{自己}, { landlordId })，邀請碼只在前端比對；
// 規則不驗，等於任何租客改一行就能把自己掛到任意房東名下——而 properties、
// meter_readings 等多處規則正是以 users.landlordId 判斷「這位租客屬於誰」來放行讀取。
// 改由伺服端查驗邀請碼後代寫，firestore.rules 隨之鎖住租客自改 landlordId。
const assertTenantCaller = async (db, request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  if (!request.auth) throw new HttpsError('unauthenticated', '請先登入');
  const uid = request.auth.uid;
  const snap = await db.collection('users').doc(uid).get();
  if (!snap.exists) throw new HttpsError('not-found', '找不到您的帳號資料');
  const role = snap.data().role;
  if (role !== 'tenant') throw new HttpsError('permission-denied', '僅租客可變更房東綁定');
  return uid;
};

exports.bindLandlordByCode = onCall({ region: 'asia-east1' }, async (request) => {
  const { HttpsError } = require('firebase-functions/v2/https');
  const db = getFirestore();
  const uid = await assertTenantCaller(db, request);

  const code = String((request.data || {}).code || '').trim().toUpperCase();
  if (!code) throw new HttpsError('invalid-argument', '請輸入房東邀請碼');

  const snap = await db.collection('users')
    .where('landlordCode', '==', code)
    .where('role', '==', 'landlord')
    .limit(1)
    .get();
  const landlord = snap.docs[0];
  if (!landlord) throw new HttpsError('not-found', '找不到此邀請碼對應的房東');
  if (await platform.isPaused(db, landlord.id)) throw new HttpsError('failed-precondition', '此房東的服務已暫停');

  await db.collection('users').doc(uid).update({ landlordId: landlord.id });

  logger.info('bindLandlordByCode', { uid, landlordId: landlord.id });
  return { landlordId: landlord.id, landlordName: landlord.data().name || '房東' };
});

exports.unbindLandlord = onCall({ region: 'asia-east1' }, async (request) => {
  const db = getFirestore();
  const uid = await assertTenantCaller(db, request);

  await db.collection('users').doc(uid).update({ landlordId: null });

  logger.info('unbindLandlord', { uid });
  return { success: true };
});
