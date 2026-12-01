const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { initializeApp: initializeAdmin } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')
const { initializeApp, deleteApp } = require('firebase/app')
const { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } = require('firebase/auth')
const { getFirestore: getClientFirestore, connectFirestoreEmulator, getDoc, setDoc, doc } = require('firebase/firestore')

const projectId = 'demo-smarttag-review'
if (process.env.GCLOUD_PROJECT !== projectId ||
    process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8085' ||
    !['127.0.0.1:9099', 'localhost:9099'].includes(process.env.FIREBASE_AUTH_EMULATOR_HOST)) {
  throw new Error('僅允許使用本機 SmartTag demo 模擬器')
}
const db = getFirestore(initializeAdmin({ projectId }))
const apps = []
after(async () => {
  await Promise.all(apps.map(deleteApp))
  await db.terminate()
})
const api = 'http://127.0.0.1:5001/' + projectId + '/asia-east1/smartTag'
async function request(action, fields = {}, actor) {
  const headers = { 'Content-Type': 'application/json' }
  if (actor) headers.Authorization = 'Bearer ' + await actor.user.getIdToken()
  const response = await fetch(api, { method: 'POST', headers, body: JSON.stringify({ data: { ...fields, action } }) })
  const body = await response.json()
  return { ...body, status: response.status, cache: response.headers.get('Cache-Control'), location: response.headers.get('Location') }
}
async function ok(...args) {
  const response = await request(...args)
  assert.equal(response.status, 200, JSON.stringify(response.error))
  return response.result
}
async function expectStatus(status, ...args) {
  assert.equal((await request(...args)).status, status)
}
async function account(role, landlordId) {
  const app = initializeApp({ projectId, apiKey: 'demo-key' }, randomUUID())
  apps.push(app)
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const browserDb = getClientFirestore(app)
  connectFirestoreEmulator(browserDb, '127.0.0.1', 8085)
  const credential = await createUserWithEmailAndPassword(auth, randomUUID() + '@example.test', 'SmartTagTest12!')
  const { user } = credential
  await db.doc('users/' + user.uid).set({ role, ...(landlordId ? { landlordId } : {}) })
  return { user, uid: user.uid, browserDb }
}

test('SmartTag P0/P1 權限、生命週期與報修整合', async t => {
  const landlord = await account('landlord')
  const landlordB = await account('landlord')
  const tenant = await account('tenant', landlord.uid)
  const tenantB = await account('tenant', landlord.uid)
  const former = await account('tenant', landlord.uid)
  const renter = (user, roomId, extra = {}) => ({
    uid: user.uid, name: '私人姓名', landlordId: landlord.uid, roomId, status: 'active',
    leaseStart: '2024-01-01', leaseEnd: '2099-01-01', ...extra,
  })
  await Promise.all([
    db.doc('properties/propertyA').set({ landlordId: landlord.uid }),
    db.doc('properties/propertyB').set({ landlordId: landlordB.uid }),
    db.doc('rooms/roomA').set({ landlordId: landlord.uid, propertyId: 'propertyA', status: 'occupied', name: '私人房號 A' }),
    db.doc('rooms/roomB').set({ landlordId: landlord.uid, propertyId: 'propertyA', status: 'occupied', name: '私人房號 B' }),
    db.doc('rooms/foreign').set({ landlordId: landlordB.uid, propertyId: 'propertyB', status: 'vacant', name: '其他物業' }),
    db.doc('tenants/tenantA').set(renter(tenant, 'roomA')),
    db.doc('tenants/tenantB').set(renter(tenantB, 'roomB')),
    db.doc('tenants/former').set(renter(former, 'roomA', { isHistorical: true, status: 'inactive' })),
  ])
  const room = { targetId: 'roomA' }
  let roomToken
  let asset
  let assetToken
  await t.test('預設關閉、白名單與跨房東隔離', async () => {
    assert.deepEqual(await ok('status', {}, landlord), { enabled: false })
    await expectStatus(404, 'issue', room, landlord)
    await db.doc('system_config/smarttag').set({ enabled: true, landlordIds: [landlord.uid, landlordB.uid] })
    assert.deepEqual(await ok('status', {}, landlord), { enabled: true })
    await expectStatus(403, 'manage', room, landlordB)
    await expectStatus(403, 'manage', room, tenant)
    await expectStatus(403, 'issue', room)
    await expectStatus(400, 'issue', { targetId: '../roomA' }, landlord)
    await expectStatus(404, 'resolve', { token: 'https://example.test/' })
  })
  await t.test('標籤待驗證、發行不保存明碼、啟用、換標與停用', async () => {
    roomToken = (await ok('issue', room, landlord)).token
    assert.match(roomToken, /^[A-Za-z0-9_-]{32}$/)
    await expectStatus(404, 'resolve', { token: roomToken })
    await expectStatus(400, 'activate', { ...room, token: '0'.repeat(32) }, landlord)
    await expectStatus(403, 'activate', { ...room, token: roomToken }, landlordB)
    await ok('activate', { ...room, token: roomToken }, landlord)
    const stored = await db.collection('smarttag_tags').get()
    assert.equal(stored.size, 1)
    assert.equal(JSON.stringify(stored.docs[0].data()).includes(roomToken), false)
    assert.equal(stored.docs[0].id.includes(roomToken), false)
    const replacement = (await ok('issue', room, landlord)).token
    await expectStatus(404, 'resolve', { token: roomToken })
    await ok('activate', { ...room, token: replacement }, landlord)
    await ok('revoke', { ...room, reason: 'lost' }, landlord)
    await expectStatus(404, 'resolve', { token: replacement })
    roomToken = (await ok('issue', room, landlord)).token
    await ok('activate', { ...room, token: roomToken }, landlord)
  })
  await t.test('訪客投影、房客 Wi-Fi 隔離、退租、封存與禁止直接讀寫', async () => {
    const scan = { token: roomToken }
    const privateFields = { ssid: 'private-ssid', password: 'private-wifi', shareWifi: true }
    const publicFields = { transport: '測試交通資訊', trash: '僅供測試', source: '虛構資料', checkedOn: '2026-01-01' }
    await expectStatus(400, 'saveGuide', { ...room, published: true, trash: '缺來源' }, landlord)
    await ok('saveGuide', { ...room, ...privateFields, ...publicFields, published: false, revision: 0 }, landlord)
    assert.deepEqual(await ok('resolve', scan), { kind: 'room', access: 'visitor', guide: null })
    await expectStatus(409, 'saveGuide', { ...room, ...privateFields, revision: 0 }, landlord)
    await ok('saveGuide', { ...room, ...privateFields, ...publicFields, published: true, revision: 1 }, landlord)
    const anonymous = await request('resolve', scan)
    assert.match(anonymous.cache, /no-store/)
    assert.equal(anonymous.location, null)
    assert.equal(anonymous.result.guide.transport, publicFields.transport)
    assert.deepEqual(Object.keys(anonymous.result).sort(), ['access', 'guide', 'kind'])
    for (const actor of [landlordB, tenantB, former]) assert.deepEqual(await ok('resolve', scan, actor), anonymous.result)
    const authorized = await ok('resolve', scan, tenant)
    assert.equal(authorized.name, '私人房號 A')
    assert.deepEqual(authorized.wifi, { ssid: privateFields.ssid, password: privateFields.password })
    assert.ok(authorized.lease.remainingDays > 0)
    const contractRef = db.doc('contracts/leaseA')
    await db.doc('tenants/tenantA').update({ contractId: contractRef.id })
    assert.deepEqual(await ok('resolve', scan, tenant), anonymous.result)
    await contractRef.set({ landlordId: landlord.uid, tenantDocId: 'tenantA', roomId: 'roomA',
      status: 'active', startDate: '2024-01-01', endDate: '2099-01-01' })
    assert.equal((await ok('resolve', scan, tenant)).access, 'tenant')
    await contractRef.update({ status: 'inactive' })
    assert.deepEqual(await ok('resolve', scan, tenant), anonymous.result)
    await contractRef.update({ status: 'active' })
    await db.doc('tenants/tenantA').update({ moveOutSummary: { moveOutDate: '2025-01-01' } })
    assert.deepEqual(await ok('resolve', scan, tenant), anonymous.result)
    await db.doc('tenants/tenantA').set(renter(tenant, 'roomA'))
    await ok('saveGuide', { ...room, ...privateFields, shareWifi: false, revision: 2 }, landlord)
    assert.equal((await ok('resolve', scan, tenant)).wifi, null)
    assert.equal((await ok('resolve', scan, landlord)).wifi.password, privateFields.password)
    await db.doc('platform_accounts/' + landlord.uid).set({ archived: true })
    await expectStatus(404, 'resolve', scan)
    await db.doc('platform_accounts/' + landlord.uid).delete()
    for (const collection of ['smarttag_tags', 'smarttag_assets', 'smarttag_events', 'smarttag_private_guides', 'smarttag_public_guides', 'smarttag_bindings']) {
      const raw = doc(landlord.browserDb, collection, 'roomA')
      await assert.rejects(getDoc(raw), { code: 'permission-denied' })
      await assert.rejects(setDoc(raw, { landlordId: landlord.uid }), { code: 'permission-denied' })
    }
  })
  await t.test('設備欄位驗證、投影、報修冪等、修改衝突、調度撤標與報廢履歷', async () => {
    const input = { ...room, name: '冷氣機', category: '冷暖', serial: 'private-serial', cost: 23000, manual: '測試說明' }
    await expectStatus(400, 'createAsset', { ...input, cost: -1 }, landlord)
    await expectStatus(400, 'createAsset', { ...input, warrantyEnd: '2026-02-29' }, landlord)
    await expectStatus(400, 'createAsset', { ...input, photo: 'data:image/svg+xml;base64,PHN2Zz4=' }, landlord)
    asset = { targetType: 'asset', targetId: (await ok('createAsset', input, landlord)).assetId }
    const inventory = await ok('manage', room, landlord)
    assert.equal(inventory.assets[0].cost, input.cost)
    assert.equal(inventory.assets[0].version, 1)
    assetToken = (await ok('issue', asset, landlord)).token
    await ok('activate', { ...asset, token: assetToken }, landlord)
    const scan = { token: assetToken }
    await expectStatus(404, 'resolve', scan)
    await expectStatus(404, 'resolve', scan, tenantB)
    assert.equal((await ok('resolve', { token: roomToken }, landlord)).occupantName, '私人姓名')
    const safe = await ok('resolve', scan, tenant)
    assert.equal(safe.assetId, asset.targetId)
    assert.equal(safe.manual, input.manual)
    for (const field of ['cost', 'serial', 'roomId', 'photo', 'purchaseDate']) assert.equal(field in safe, false)
    const repair = { assetId: asset.targetId, requestId: randomUUID(), title: '冷氣機', description: '沒有冷風' }
    await expectStatus(403, 'repair', repair, tenantB)
    await Promise.all([ok('repair', repair, tenant), ok('repair', repair, tenant)])
    const tickets = await db.collection('repair_requests').where('assetId', '==', asset.targetId).get()
    assert.equal(tickets.size, 1)
    const ticket = tickets.docs[0]
    assert.equal(ticket.data().landlordId, landlord.uid)
    assert.equal(ticket.data().tenantId, tenant.uid)
    await assert.rejects(setDoc(doc(tenant.browserDb, 'repair_requests', 'forged'), { tenantId: tenant.uid, assetId: asset.targetId }), { code: 'permission-denied' })
    await assert.rejects(setDoc(doc(tenant.browserDb, 'repair_requests', 'smarttag_forged'), { tenantId: tenant.uid }), { code: 'permission-denied' })
    await assert.rejects(setDoc(doc(landlord.browserDb, 'repair_requests', ticket.id), { assetId: 'wrong' }, { merge: true }), { code: 'permission-denied' })
    await ticket.ref.delete()
    await ok('repair', repair, tenant)
    assert.equal((await ticket.ref.get()).exists, false)
    await expectStatus(403, 'transferAsset', { ...asset, version: 1, roomId: 'foreign' }, landlord)
    await ok('updateAsset', { ...input, ...asset, version: 1, name: '冷氣二號' }, landlord)
    await expectStatus(409, 'transferAsset', { ...asset, version: 1, roomId: 'roomB' }, landlord)
    await ok('transferAsset', { ...asset, version: 2, roomId: 'roomB' }, landlord)
    await expectStatus(404, 'resolve', scan, tenant)
    await expectStatus(403, 'repair', { ...repair, requestId: randomUUID() }, tenant)
    const newToken = (await ok('issue', asset, landlord)).token
    await ok('activate', { ...asset, token: newToken }, landlord)
    await expectStatus(404, 'resolve', { token: newToken }, tenant)
    assert.equal((await ok('resolve', { token: newToken }, tenantB)).name, '冷氣二號')
    await ok('archiveAsset', { ...asset, version: 3 }, landlord)
    await expectStatus(404, 'resolve', { token: newToken }, tenantB)
    const archived = await ok('manage', asset, landlord)
    assert.equal(archived.asset.status, 'archived')
    assert.deepEqual(archived.history.map(event => event.action), ['archiveAsset', 'transferAsset', 'updateAsset', 'createAsset'])
  })
  await t.test('匿名短時間大量解析受到節流', async () => {
    let limited = false
    for (let i = 0; i < 61; i++) {
      const response = await request('resolve', { token: 'bad' })
      if (response.status === 429) {
        limited = true
        break
      }
      assert.equal(response.status, 404)
    }
    assert.equal(limited, true)
  })
})
