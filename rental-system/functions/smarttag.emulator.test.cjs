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
    await db.doc('smarttag_rate_config/default').set({ enabled: true, key: randomUUID(), perMinute: 150 })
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
  let operationsAsset
  await t.test('P1 配置版本、租客唯讀與簽署點交快照', async () => {
    operationsAsset = (await ok('createAsset', { ...room, name: '設備甲', model: '樣品 01' }, landlord)).assetId
    const shape = { id: 'equipment', kind: 'asset', assetId: operationsAsset, x: 20, y: 30, width: 80, height: 60, rotation: 90 }
    const layout = { ...room, version: 0, width: 400, height: 500, grid: 10, shapes: [shape] }
    await expectStatus(403, 'saveLayout', layout, tenant)
    await expectStatus(400, 'saveLayout', { ...layout, shapes: [{ ...shape, x: 399 }] }, landlord)
    const saved = await ok('saveLayout', layout, landlord)
    assert.equal(saved.layout.version, 1)
    await expectStatus(409, 'saveLayout', layout, landlord)
    await expectStatus(403, 'layout', room, tenantB)
    await expectStatus(403, 'layout', room, former)
    assert.equal((await ok('layout', room, tenant)).layout.shapes[0].assetId, operationsAsset)

    const inspectionData = { landlordId: landlord.uid, tenantId: tenant.uid, roomId: 'roomA', status: 'draft',
      items: [{ key: 'fixture', kind: 'asset', name: '樣品' }] }
    const inspectionRef = db.doc('inspections/smartfixture')
    await inspectionRef.set(inspectionData)
    const snapshotInput = { ...room, inspectionId: inspectionRef.id, includeLayout: true,
      mappings: [{ key: 'fixture', assetId: operationsAsset }] }
    await expectStatus(403, 'saveInspectionAssets', snapshotInput, landlordB)
    const savedInspection = await ok('saveInspectionAssets', snapshotInput, landlord)
    assert.equal(savedInspection.snapshot.layout.version, 1)
    assert.equal(savedInspection.snapshot.items[0].assetId, operationsAsset)
    await inspectionRef.update({ status: 'signed' })
    await expectStatus(400, 'saveInspectionAssets', snapshotInput, landlord)
    await assert.rejects(setDoc(doc(landlord.browserDb, 'inspections', inspectionRef.id), { status: 'draft' }, { merge: true }), { code: 'permission-denied' })
    await assert.rejects(setDoc(doc(landlord.browserDb, 'inspections', inspectionRef.id), { smartTagSnapshot: {} }, { merge: true }), { code: 'permission-denied' })
    const listed = await getDoc(doc(tenant.browserDb, 'inspections', inspectionRef.id))
    assert.equal(listed.data().smartTagSnapshot.items[0].name, '設備甲')
    await ok('updateAsset', { targetType: 'asset', targetId: operationsAsset, version: 1, name: '新名稱' }, landlord)
    assert.deepEqual((await inspectionRef.get()).data().smartTagSnapshot, savedInspection.snapshot)
  })
  let location
  let stockItem
  await t.test('P2 耗材同時領用、重送冪等、反向交易、保養與費用歸戶', async () => {
    location = (await ok('saveLocation', { ...room, name: '置物箱', version: 0 }, landlord)).id
    stockItem = (await ok('saveStock', { ...room, name: '過濾網', unit: '片', unitCost: 65, minimum: 2,
      locationId: location, version: 0 }, landlord)).id
    const record = { ...room, stockItemId: stockItem, quantity: 4, operation: 'receive', requestId: randomUUID() }
    await Promise.all([ok('moveStock', record, landlord), ok('moveStock', record, landlord)])
    await expectStatus(409, 'moveStock', { ...record, quantity: 2 }, landlord)
    await expectStatus(403, 'moveStock', record, tenant)
    const take = { ...room, stockItemId: stockItem, quantity: 3, operation: 'take' }
    const outcomes = await Promise.all([request('moveStock', { ...take, requestId: randomUUID() }, landlord),
      request('moveStock', { ...take, requestId: randomUUID() }, landlord)])
    assert.deepEqual(outcomes.map(result => result.status).sort(), [200, 400])
    const balance = (await ok('operations', room, landlord)).stock.find(row => row.id === stockItem)
    assert.equal(balance.quantity, 1)
    const reversal = { ...room, stockItemId: stockItem, operation: 'reverse', reversalId: outcomes.find(row => row.result).result.id }
    await ok('moveStock', { ...reversal, requestId: randomUUID() }, landlord)
    await expectStatus(409, 'moveStock', { ...reversal, requestId: randomUUID() }, landlord)
    assert.equal((await ok('operations', room, landlord)).stock.find(row => row.id === stockItem).quantity, 4)
    await assert.rejects(setDoc(doc(landlord.browserDb, 'smarttag_stock', stockItem), { quantity: 99 }, { merge: true }), { code: 'permission-denied' })

    const repairRef = db.doc('repair_requests/maintenanceFixture')
    await repairRef.set({ landlordId: landlord.uid, roomId: 'roomA', assetId: operationsAsset, status: 'completed' })
    const service = { ...room, assetId: operationsAsset, performedAt: '2025-01-01', nextDueAt: '2025-02-01',
      labor: 50, parts: 17, type: 'service', repairId: repairRef.id, requestId: randomUUID() }
    await expectStatus(403, 'recordMaintenance', service, tenant)
    const records = await Promise.all([ok('recordMaintenance', service, landlord), ok('recordMaintenance', service, landlord)])
    assert.equal(records[0].id, records[1].id)
    await expectStatus(409, 'recordMaintenance', { ...service, requestId: randomUUID() }, landlord)
    const bills = await db.collection('bills').where('relatedRepairId', '==', repairRef.id).get()
    assert.equal(bills.size, 1)
    assert.equal(bills.docs[0].data().amount, 67)
    assert.equal(bills.docs[0].data().propertyId, 'propertyA')
    await assert.rejects(setDoc(doc(landlord.browserDb, 'bills', 'forgedSmartTagExpense'), {
      landlordId: landlord.uid, relatedRepairId: 'smarttag_forged',
    }), { code: 'permission-denied' })
    await bills.docs[0].ref.delete()
    await expectStatus(409, 'recordMaintenance', { ...service, requestId: randomUUID() }, landlord)
  })
  await t.test('P3 批次整批授權、依物業列舉、儲位 QR 撤銷及電表裝置金鑰', async () => {
    const listed = await ok('studioTargets', { propertyId: 'propertyA', targetType: 'stock' }, landlord)
    assert.equal(listed.targets[0].id, stockItem)
    await expectStatus(403, 'studioTargets', { propertyId: 'propertyB' }, landlord)
    const localTargets = [{ targetType: 'location', targetId: location }, { targetType: 'stock', targetId: stockItem }]
    await expectStatus(403, 'issueBatch', { targets: [...localTargets, { targetType: 'room', targetId: 'foreign' }] }, landlord)
    const batch = await ok('issueBatch', { targets: localTargets }, landlord)
    assert.equal(batch.tags.length, 2)
    for (const tag of batch.tags) {
      assert.ok(tag.url.endsWith('/t/' + tag.token))
      await expectStatus(404, 'resolve', { token: tag.token }, landlord)
      await ok('activate', tag, landlord)
      await expectStatus(404, 'resolve', { token: tag.token }, tenant)
      assert.equal((await ok('resolve', { token: tag.token }, landlord)).kind, tag.targetType)
      await ok('revoke', tag, landlord)
      await expectStatus(404, 'resolve', { token: tag.token }, landlord)
    }
    const meterId = (await ok('saveAuxiliary', { ...room, name: '測試電表', kind: 'meter', version: 0 }, landlord)).id
    const other = (await ok('saveAuxiliary', { ...room, name: '測試電表二', kind: 'meter', version: 0 }, landlord)).id
    const { deviceKey } = await ok('provisionMeter', { ...room, meterId }, landlord)
    const reading = { meterId, deviceKey, sequence: 1, kwh: 23.4 }
    await expectStatus(404, 'meterReading', { ...reading, meterId: other })
    await ok('meterReading', reading)
    await ok('meterReading', reading)
    await expectStatus(409, 'meterReading', { ...reading, kwh: 25 })
    await expectStatus(400, 'meterReading', { ...reading, sequence: 2, kwh: 22 })
    assert.equal((await ok('operations', room, landlord)).meters.find(row => row.id === meterId).kwh, 23.4)
    await ok('revokeMeter', { ...room, meterId }, landlord)
    await expectStatus(404, 'meterReading', { ...reading, sequence: 2 })
    await db.doc('smarttag_plans/' + landlord.uid).set({ tier: 'doorplate' })
    assert.deepEqual(await ok('plan', {}, landlord), { tier: 'doorplate' })
    await expectStatus(403, 'operations', room, landlord)
    await expectStatus(403, 'issueBatch', { targets: localTargets }, landlord)
    await db.doc('smarttag_plans/' + landlord.uid).delete()
  })
  await t.test('NFC Studio 短效授權與角色隔離', async () => {
    await expectStatus(403, 'startStudio', {}, tenant)
    const session = (await ok('startStudio', {}, landlord)).studioSession
    assert.match(session, /^[A-Za-z0-9_-]{32}$/)
    const auth = { studioSession: session }
    const properties = (await ok('studioTargets', auth)).properties
    assert.deepEqual(properties.map(row => row.id), ['propertyA'])
    await expectStatus(403, 'studioTargets', { ...auth, propertyId: 'propertyB' })
    await expectStatus(403, 'plan', auth)
    await expectStatus(403, 'operations', { ...room, ...auth })
    const item = (await ok('issueBatch', { ...auth, targets: [{ targetType: 'room', targetId: 'roomB' }] })).tags[0]
    await ok('activate', { ...item, ...auth })
    assert.equal((await ok('resolve', { token: item.token })).kind, 'room')
    await ok('revoke', { ...item, ...auth })
    await expectStatus(404, 'resolve', { token: item.token })
    const another = (await ok('startStudio', {}, landlord)).studioSession
    await expectStatus(403, 'studioTargets', auth)
    const digest = require('node:crypto').createHash('sha256').update(another).digest('hex')
    await db.doc('smarttag_studio_sessions/' + digest).update({ expireAt: new Date(Date.now() - 1000) })
    await expectStatus(403, 'studioTargets', { studioSession: another })
    const latest = (await ok('startStudio', {}, landlord)).studioSession
    await ok('stopStudio', {}, landlord)
    await expectStatus(403, 'studioTargets', { studioSession: latest })
  })
  await t.test('App Check 可限制登入操作並保留匿名門牌相容性', async () => {
    const flag = db.doc('system_config/smarttag')
    await flag.update({ requireAppCheck: true })
    try {
      await expectStatus(400, 'manage', room, landlord)
      await expectStatus(400, 'resolve', { token: roomToken }, tenant)
      assert.equal((await ok('resolve', { token: roomToken })).access, 'visitor')
    } finally { await flag.update({ requireAppCheck: false }) }
  })
  await t.test('匿名短時間大量解析受到節流', async () => {
    let limited = false
    for (let i = 0; i < 121; i++) {
      const response = await request('resolve', { token: 'bad' })
      if (response.status === 429) {
        limited = true
        break
      }
      assert.equal(response.status, 404)
    }
    assert.equal(limited, true)
    const shared = await db.collection('smarttag_rate_limits').get()
    assert.ok(shared.docs.some(doc => doc.data().count > 0))
    assert.ok(shared.docs.every(doc => /^[a-f0-9]{64}$/.test(doc.id) && doc.data().expireAt))
  })
})
