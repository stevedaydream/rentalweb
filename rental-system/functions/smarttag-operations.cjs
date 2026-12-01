const { randomBytes, randomUUID } = require('node:crypto')
const READ_ACTIONS = ['layout', 'operations', 'studioTargets']

function layoutView(data) {
  if (!data) return null
  const { version, width, height, grid, shapes, background } = data
  return { version, width, height, grid, shapes, ...(background ? { background } : {}) }
}

async function extensions(ctx) {
  const { input, db, tx, read, ref, uid, today, user, flag, target, targetId, targetType,
    getTarget, getTenant, enabled, audit, id, text, date, hash, invalid, denied, fail, timestamp } = ctx
  const action = input.action
  const owner = user?.role === 'landlord' && target.landlordId === uid
  const fields = { landlordId: target.landlordId, propertyId: target.propertyId, roomId: target.roomId }
  const owned = data => data?.landlordId === fields.landlordId && data.propertyId === fields.propertyId && data.roomId === fields.roomId
  const numeric = (value, min, max, integer = false) => {
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isSafeInteger(value))) invalid()
    return value
  }
  const money = (value = 0) => Math.round(numeric(value, 0, 1e8) * 100) / 100
  const version = (data, expected) => {
    if ((data?.version ?? 0) !== expected) fail('aborted', '資料已更新，請重新載入')
  }
  const list = async (collection, field, key, max = 100) =>
    (await tx.get(db.collection(collection).where(field, '==', key).limit(max))).docs
  const rows = (docs, project) => docs.filter(doc => owned(doc.data())).map(doc => project(doc.id, doc.data()))
  const layoutRef = ref('smarttag_layouts', target.roomId)
  const loadLayout = async () => {
    const saved = await read(layoutRef)
    return owned(saved) ? saved : null
  }
  const checkAsset = async assetId => {
    const asset = await getTarget('asset', id(assetId), denied)
    if (asset.roomId !== target.roomId || asset.landlordId !== target.landlordId || asset.asset.status === 'archived') denied()
    return asset.asset
  }
  const checkRepair = async repairId => {
    const repair = await read(ref('repair_requests', id(repairId)))
    if (!repair || repair.landlordId !== fields.landlordId || repair.roomId !== fields.roomId) denied()
    return repair
  }

  if (action === 'layout') {
    if (!owner && !await getTenant(target, user)) denied()
    const layout = layoutView(await loadLayout())
    if (layout && !owner) {
      const candidates = await list('smarttag_assets', 'roomId', target.roomId, 200)
      const active = new Set(candidates.filter(doc => owned(doc.data()) && doc.data().status !== 'archived').map(doc => doc.id))
      layout.shapes = layout.shapes.filter(shape => !shape.assetId || active.has(shape.assetId))
    }
    return { layout }
  }
  if (!owner || !enabled(flag, uid)) denied()

  if (action === 'saveLayout') {
    const current = await loadLayout()
    version(current, input.version)
    const width = numeric(input.width, 100, 10000, true)
    const height = numeric(input.height, 100, 10000, true)
    const grid = numeric(input.grid, 5, 100, true)
    const background = input.background ?? current?.background ?? ''
    if (typeof background !== 'string' || background.length > 400000 ||
        (background && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(background))) invalid()
    if (!Array.isArray(input.shapes) || input.shapes.length > 80) invalid()
    const ids = new Set()
    const assets = new Set()
    const shapes = []
    for (const item of input.shapes) {
      if (!item || !['wall', 'door', 'furniture', 'asset'].includes(item.kind)) invalid()
      const key = id(item.id)
      if (ids.has(key)) invalid()
      ids.add(key)
      const shape = {
        id: key, kind: item.kind, label: text(item.label, 60),
        x: numeric(item.x, 0, width), y: numeric(item.y, 0, height),
        width: numeric(item.width, 5, width), height: numeric(item.height, 5, height),
        rotation: numeric(item.rotation, -360, 360),
      }
      if (shape.x + shape.width > width || shape.y + shape.height > height) invalid()
      if (item.kind === 'asset') {
        const assetId = id(item.assetId)
        if (assets.has(assetId)) invalid()
        const asset = await checkAsset(assetId)
        assets.add(assetId)
        shape.assetId = assetId
        shape.label = asset.name
      }
      shapes.push(shape)
    }
    const next = { width, height, grid, shapes, background, version: input.version + 1 }
    tx.set(layoutRef, { ...fields, ...next, updatedAt: timestamp() })
    tx.create(layoutRef.collection('versions').doc(), { ...fields, ...next, actorId: uid, createdAt: timestamp() })
    audit('layout.save', target, { version: next.version })
    return { layout: layoutView(next) }
  }

  if (action === 'saveInspectionAssets') {
    const inspectionRef = ref('inspections', id(input.inspectionId))
    const inspection = await read(inspectionRef)
    if (!inspection || inspection.landlordId !== uid || inspection.roomId !== target.roomId) denied()
    if (inspection.status !== 'draft') fail('failed-precondition', '只可修改點交草稿')
    if (!Array.isArray(input.mappings) || input.mappings.length > 80) invalid()
    const keys = new Set()
    const assetIds = new Set()
    const items = []
    for (const mapping of input.mappings) {
      if (!mapping || typeof mapping.key !== 'string' || mapping.key.length > 128 ||
          !inspection.items?.some(item => item.key === mapping.key && item.kind === 'asset')) invalid()
      const assetId = id(mapping.assetId)
      if (keys.has(mapping.key) || assetIds.has(assetId)) invalid()
      keys.add(mapping.key)
      assetIds.add(assetId)
      const asset = await checkAsset(assetId)
      items.push({ itemKey: mapping.key, assetId, name: asset.name, brand: asset.brand, model: asset.model })
    }
    const layout = input.includeLayout === true ? layoutView(await loadLayout()) : null
    if (layout) delete layout.background
    const snapshot = { items, layout, roomId: target.roomId }
    tx.update(inspectionRef, { smartTagSnapshot: snapshot, updatedAt: timestamp() })
    audit('inspection.assets', target, { inspectionId: inspectionRef.id, count: items.length })
    return { snapshot }
  }

  const locationRef = key => ref('smarttag_locations', key)
  const stockRef = key => ref('smarttag_stock', key)
  const movementRef = key => ref('smarttag_stock_movements', key)
  const maintenanceRef = key => ref('smarttag_maintenance', key)
  const auxiliaryRef = key => ref('smarttag_auxiliary', key)
  const toEvent = (key, data) => {
    const { createdAt, updatedAt, ...event } = data
    return { ...event, id: key, ...(createdAt ? { at: createdAt.toDate().toISOString() } : {}) }
  }

  if (action === 'provisionMeter' || action === 'revokeMeter') {
    const meterId = id(input.meterId)
    const meter = await getTarget('meter', meterId, denied)
    if (meter.landlordId !== uid || meter.roomId !== target.roomId) denied()
    const keyRef = ref('smarttag_meter_keys', meterId)
    if (action === 'revokeMeter') {
      tx.delete(keyRef)
      audit('meter.revoke', target, { meterId })
      return { ok: true }
    }
    const deviceKey = randomBytes(24).toString('base64url')
    tx.set(keyRef, { ...fields, provisionId: randomUUID(), hash: hash(deviceKey), updatedAt: timestamp() })
    audit('meter.provision', target, { meterId })
    return { deviceKey }
  }

  if (action === 'operations') {
    const readRoom = collection => list(collection, 'roomId', target.roomId)
    const [locations, stock, movements, maintenance, auxiliary, meters] = await Promise.all([
      readRoom('smarttag_locations'), readRoom('smarttag_stock'),
      tx.get(db.collection('smarttag_stock_movements').where('roomId', '==', target.roomId)
        .orderBy('createdAt', 'desc').limit(100)).then(snap => snap.docs),
      readRoom('smarttag_maintenance'), readRoom('smarttag_auxiliary'), readRoom('smarttag_meter_latest'),
    ])
    return { locations: rows(locations, toEvent), stock: rows(stock, toEvent),
      movements: rows(movements, toEvent), maintenance: rows(maintenance, toEvent),
      auxiliary: rows(auxiliary, toEvent), meters: rows(meters, (id, row) => ({ id, kwh: row.kwh, at: row.updatedAt.toDate().toISOString() })), today }
  }

  if (action === 'saveLocation' || action === 'saveAuxiliary') {
    const collection = action === 'saveLocation' ? 'smarttag_locations' : 'smarttag_auxiliary'
    const docRef = input.id ? ref(collection, id(input.id)) : db.collection(collection).doc()
    const previous = input.id ? await read(docRef) : null
    if (input.id && !owned(previous)) denied()
    version(previous, input.version)
    const name = text(input.name, 100, true)
    const extra = action === 'saveLocation' ? {} : {
      kind: ['meter', 'common'].includes(input.kind) ? input.kind : invalid(),
      instructions: text(input.instructions, 2000),
    }
    if (previous?.kind && previous.kind !== extra.kind) invalid()
    tx.set(docRef, { ...fields, ...extra, name, version: input.version + 1, updatedAt: timestamp() })
    audit(action, target, { recordId: docRef.id })
    return { id: docRef.id }
  }

  if (action === 'saveStock') {
    const locationId = id(input.locationId)
    if (!owned(await read(locationRef(locationId)))) denied()
    const docRef = input.id ? stockRef(id(input.id)) : db.collection('smarttag_stock').doc()
    const previous = input.id ? await read(docRef) : null
    if (input.id && !owned(previous)) denied()
    version(previous, input.version)
    if (previous?.quantity && previous.locationId !== locationId) fail('failed-precondition', '請先將原儲位結存調整為零')
    const name = text(input.name, 100, true)
    const unit = text(input.unit, 20, true)
    if (previous?.quantity && previous.unit !== unit) fail('failed-precondition', '有結存時不可更改庫存單位')
    tx.set(docRef, { ...fields, locationId, name, unit, quantity: previous?.quantity ?? 0,
      minimum: numeric(input.minimum, 0, 1e8, true), unitCost: money(input.unitCost),
      version: input.version + 1, updatedAt: timestamp() })
    audit('stock.save', target, { stockItemId: docRef.id })
    return { id: docRef.id }
  }

  if (action === 'moveStock') {
    const stockItemId = id(input.stockItemId)
    const itemRef = stockRef(stockItemId)
    const item = await read(itemRef)
    if (!owned(item) || !owned(await read(locationRef(item.locationId)))) denied()
    const operation = input.operation
    if (!['receive', 'take', 'return', 'count', 'reverse'].includes(operation)) invalid()
    const requestId = id(input.requestId)
    const key = hash(uid + '/stock/' + requestId)
    const docRef = movementRef(key)
    const repairId = input.repairId ? id(input.repairId) : null
    const assetId = input.assetId ? id(input.assetId) : null
    const reversalId = operation === 'reverse' ? id(input.reversalId) : null
    const quantity = operation === 'reverse' ? null : numeric(input.quantity, operation === 'count' ? 0 : 1, 1e8, true)
    const fingerprint = hash(JSON.stringify([stockItemId, operation, quantity, assetId, repairId, reversalId]))
    const previous = await read(docRef)
    if (previous) {
      if (!owned(previous) || previous.fingerprint !== fingerprint) fail('already-exists', '請求識別碼已用於其他異動')
      return { id: key, quantity: previous.balance }
    }
    if (assetId) await checkAsset(assetId)
    if (repairId) {
      const repair = await checkRepair(repairId)
      if (assetId && repair.assetId && repair.assetId !== assetId) denied()
    }
    let delta = operation === 'count' ? quantity - item.quantity : operation === 'take' ? -quantity : quantity
    let unitCost = item.unitCost
    const reversalRef = reversalId ? ref('smarttag_stock_reversals', reversalId) : null
    if (reversalRef) {
      const original = await read(movementRef(reversalId))
      if (!owned(original) || original.stockItemId !== stockItemId || original.operation === 'reverse') denied()
      if (await read(reversalRef)) fail('already-exists', '這筆異動已沖回')
      delta = -original.delta
      unitCost = original.unitCost
    }
    const balance = item.quantity + delta
    if (balance < 0 || balance > 1e8) fail('failed-precondition', '庫存數量超出可用範圍')
    if (reversalRef) tx.create(reversalRef, { ...fields, movementId: key, createdAt: timestamp() })
    tx.update(itemRef, { quantity: balance, version: item.version + 1, updatedAt: timestamp() })
    tx.create(docRef, { ...fields, actorId: uid, stockItemId, locationId: item.locationId, operation, delta, balance,
      repairId, assetId, reversalId, unitCost, fingerprint, createdAt: timestamp() })
    audit('stock.move', target, { stockItemId, movementId: key })
    return { id: key, quantity: balance }
  }

  if (action === 'recordMaintenance') {
    const assetId = id(input.assetId)
    const repairId = input.repairId ? id(input.repairId) : null
    const docRef = maintenanceRef(hash(uid + '/maintenance/' + id(input.requestId)))
    const type = ['schedule', 'service', 'inspection'].includes(input.type) ? input.type : invalid()
    const performedAt = date(input.performedAt)
    const intervalDays = numeric(input.intervalDays ?? 0, 0, 3650, true)
    const nextDueAt = date(input.nextDueAt) || (intervalDays && performedAt
      ? new Date(Date.parse(performedAt) + intervalDays * 86400000).toISOString().slice(0, 10) : '')
    const labor = money(input.labor)
    const parts = money(input.parts)
    const cost = Math.round((labor + parts) * 100) / 100
    const vendor = text(input.vendor, 100)
    const notes = text(input.notes, 2000)
    if (type === 'schedule' ? (!nextDueAt || performedAt || cost || repairId) : (!performedAt || performedAt > today ||
        (nextDueAt && nextDueAt < performedAt))) invalid()
    const data = { ...fields, assetId, repairId, type, performedAt, nextDueAt, intervalDays, labor, parts, cost, vendor, notes }
    const fingerprint = hash(JSON.stringify(data))
    const prior = await read(docRef)
    if (prior) {
      if (!owned(prior) || prior.fingerprint !== fingerprint) fail('already-exists', '請求識別碼已用於其他保養紀錄')
      return { id: docRef.id }
    }
    await checkAsset(assetId)
    const repair = repairId ? await checkRepair(repairId) : null
    if (repair?.assetId && repair.assetId !== assetId) denied()
    if (repairId && repair.status !== 'completed') fail('failed-precondition', '請先完成關聯報修')
    const repairLinkRef = repairId && cost ? ref('smarttag_maintenance_repairs', hash(uid + '/' + repairId)) : null
    if (repairLinkRef && await read(repairLinkRef)) fail('already-exists', '此報修已由 SmartTag 歸戶')
    const expenses = repairId ? (await tx.get(db.collection('bills').where('relatedRepairId', '==', repairId))).docs
      .filter(doc => doc.data().landlordId === uid && doc.data().type === 'expense') : []
    if (expenses.length > 1) fail('failed-precondition', '報修有多筆支出，請先核對帳務')
    const billRef = expenses[0]?.ref || ref('bills', 'smarttag_maintenance_' + hash(uid + '/' + (repairId || docRef.id)))
    const expense = expenses[0]?.data() || (cost ? await read(billRef) : null)
    if (expense?.smartTagMaintenanceId) fail('already-exists', '此報修已由 SmartTag 歸戶')
    if (cost && expense && Math.round(expense.amount * 100) !== Math.round(cost * 100)) {
      fail('failed-precondition', '既有報修支出與本次金額不符，請先核對帳務')
    }
    if (cost && expense) tx.update(billRef, { smartTagMaintenanceId: docRef.id, propertyId: target.propertyId, updatedAt: timestamp() })
    if (cost && !expense) tx.create(billRef, { landlordId: uid, propertyId: target.propertyId, roomId: target.roomId,
      relatedRepairId: repairId, smartTagMaintenanceId: docRef.id, amount: cost, category: '修繕費', date: performedAt,
      description: 'SmartTag 設備保養', target: target.room.name, type: 'expense', status: 'completed', history: [],
      createdAt: timestamp(), updatedAt: timestamp() })
    if (repairLinkRef) tx.create(repairLinkRef, { ...fields, repairId, maintenanceId: docRef.id, billId: billRef.id, createdAt: timestamp() })
    tx.create(docRef, { ...data, actorId: uid, fingerprint, billId: cost ? billRef.id : null, createdAt: timestamp() })
    audit('asset.maintenance', target, { assetId, maintenanceId: docRef.id })
    return { id: docRef.id }
  }
  invalid()
}

module.exports = { extensions, layoutView, READ_ACTIONS }
