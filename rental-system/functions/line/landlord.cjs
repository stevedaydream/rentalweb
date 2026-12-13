const { randomBytes } = require('node:crypto');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { HttpsError } = require('firebase-functions/v2/https');
const { caller, assertAccess } = require('../admin/service.cjs');

const CODE = /^R-[0-9a-f]{24}$/;
const isBindingCode = text => CODE.test(text);
const bindings = db => db.collection('platform_landlord_line_bindings');
const codes = db => db.collection('platform_landlord_line_codes');

async function config(db) {
  const data = (await db.collection('platform_private').doc('landlordLine').get()).data();
  return data?.channelSecret && data?.channelAccessToken && data?.botId ? data : null;
}

async function manage(db, request) {
  const user = await caller(db, request, ['landlord']);
  await assertAccess(db, user.id);
  const channel = await config(db);
  const ref = bindings(db).doc(user.id);
  const action = request.data?.action;
  if (action === 'status') {
    const binding = (await ref.get()).data();
    return { botId: channel?.botId || '', bound: !!binding?.lineUserId, displayName: binding?.displayName || '' };
  }
  if (!channel) throw new HttpsError('failed-precondition', '平台尚未設定房東管理頻道');
  if (action === 'unbind') {
    await db.runTransaction(async tx => {
      const pending = await tx.get(codes(db).where('uid', '==', user.id));
      pending.docs.forEach(doc => tx.delete(doc.ref));
      tx.delete(ref);
    });
    return { ok: true };
  }
  if (action !== 'createCode') throw new HttpsError('invalid-argument', '不支援的操作');
  const code = `R-${randomBytes(12).toString('hex')}`;
  const expiresAt = Date.now() + 600_000;
  await db.runTransaction(async tx => {
    const pending = await tx.get(codes(db).where('uid', '==', user.id));
    pending.docs.forEach(doc => tx.delete(doc.ref));
    tx.create(codes(db).doc(code), { uid: user.id, expiresAt: Timestamp.fromMillis(expiresAt) });
  });
  return { code, expiresAt };
}

async function redeem(db, code, lineUserId, displayName) {
  return db.runTransaction(async tx => {
    const codeRef = codes(db).doc(code);
    const data = (await tx.get(codeRef)).data();
    if (!data || data.expiresAt.toMillis() <= Date.now()) return false;
    const [user, state, collisions] = await Promise.all([
      tx.get(db.collection('users').doc(data.uid)),
      tx.get(db.collection('platform_accounts').doc(data.uid)),
      tx.get(bindings(db).where('lineUserId', '==', lineUserId)),
    ]);
    if (user.data()?.role !== 'landlord' || state.data()?.archived ||
        ['landlord', 'all', 'deleting', 'deleted'].includes(state.data()?.mode) ||
        collisions.docs.some(doc => doc.id !== data.uid)) return false;
    tx.set(bindings(db).doc(data.uid), { lineUserId, displayName, boundAt: FieldValue.serverTimestamp() });
    tx.delete(codeRef);
    return true;
  });
}

async function target(db, landlordId, channel, legacy) {
  if (!channel) return legacy?.ownerLineUserId && { lineUserId: legacy.ownerLineUserId, channelAccessToken: legacy.channelAccessToken };
  const binding = (await bindings(db).doc(landlordId).get()).data();
  return binding?.lineUserId && { lineUserId: binding.lineUserId, channelAccessToken: channel.channelAccessToken };
}

async function webhook(db, line, req, res, command, menu) {
  if (req.method !== 'POST') return res.sendStatus(405);
  const channel = await config(db);
  if (!channel) return res.sendStatus(503);
  if (!line.validateSignature(req.rawBody, channel.channelSecret, req.headers['x-line-signature'] || '')) return res.sendStatus(401);
  const client = new line.messagingApi.MessagingApiClient({ channelAccessToken: channel.channelAccessToken });
  for (const event of req.body?.events || []) {
    if (event.source?.type !== 'user' || !event.source.userId || !event.replyToken ||
        (event.type !== 'follow' && !(event.type === 'message' && event.message?.type === 'text'))) continue;
    const lineUserId = event.source.userId;
    const text = event.message?.text?.trim() || '';
    const reply = message => client.replyMessage({ replyToken: event.replyToken, messages: [message] });
    const replyText = text => reply({ type: 'text', text });
    if (isBindingCode(text)) {
      const profile = await client.getProfile(lineUserId).catch(() => null);
      if (await redeem(db, text, lineUserId, profile?.displayName || 'LINE 用戶')) {
        await client.replyMessage({ replyToken: event.replyToken, messages: [{ type: 'text', text: '房東管理頻道綁定成功。' }, menu()] });
      }
      else await replyText('綁定碼無效、已過期，或此 LINE 已綁定其他房東。');
      continue;
    }
    const match = await bindings(db).where('lineUserId', '==', lineUserId).limit(2).get();
    const landlordId = match.size === 1 ? match.docs[0].id : '';
    if (!landlordId) {
      await replyText('請登入租屋系統，前往「系統設定 → LINE」取得房東管理頻道綁定碼。');
      continue;
    }
    try {
      await caller(db, { auth: { uid: landlordId } }, ['landlord']);
      await assertAccess(db, landlordId);
    } catch (error) {
      if (!(error instanceof HttpsError)) throw error;
      await replyText('房東管理服務目前無法使用，請聯繫平台客服。');
      continue;
    }
    if (event.type === 'follow') await reply(menu());
    else await command(text, { landlordId }, client, event.replyToken, db);
  }
  return res.json({ ok: true });
}

module.exports = { config, isBindingCode, manage, target, webhook };
