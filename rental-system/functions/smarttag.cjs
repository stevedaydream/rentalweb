const { createHash, createHmac, randomBytes } = require('node:crypto')
const { FieldValue } = require('firebase-admin/firestore')
const { HttpsError } = require('firebase-functions/v2/https')

const { extensions, READ_ACTIONS } = require('./smarttag-operations.cjs')
const { findTrashStops } = require('./smarttag-trash.cjs')
const { SITE_URL } = require('./line/presentation.cjs')
const projectId = process.env.GCLOUD_PROJECT
const tagOrigin = typeof projectId === 'string' && /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)
  ? 'https://' + projectId + '.web.app' : SITE_URL
const EXTENSIONS = ['layout', 'saveLayout', 'saveInspectionAssets', 'operations', 'saveLocation',
  'saveAuxiliary', 'saveStock', 'moveStock', 'recordMaintenance', 'provisionMeter', 'revokeMeter']
const STUDIO_ACTIONS = ['studioTargets', 'issue', 'issueBatch', 'activate', 'revoke']
const EXTRA = { location: 'smarttag_locations', stock: 'smarttag_stock', meter: 'smarttag_auxiliary', common: 'smarttag_auxiliary' }

const TOKEN = /^[A-Za-z0-9_-]{32}$/
const ID = /^[A-Za-z0-9_-]{1,128}$/
const hash = value => createHash('sha256').update(value).digest('hex')
const fail = (code, message) => { throw new HttpsError(code, message) }
const unavailable = () => fail('not-found', '這個標籤目前無法使用')
const denied = () => fail('permission-denied', '無權使用此功能')
const invalid = () => fail('invalid-argument', '請檢查輸入內容')
const timestamp = () => FieldValue.serverTimestamp()

function text(value = '', max, required = false) {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) invalid()
  return value.trim()
}
function id(value) {
  if (typeof value !== 'string' || !ID.test(value)) invalid()
  return value
}
function date(value = '') {
  if (value === '') return ''
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid()
  const parsed = new Date(value)
  if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== value) invalid()
  return value
}
function assetFields(input) {
  const cost = input.cost ?? null
  if (cost !== null && (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0 || cost > 1e8)) invalid()
  return {
    name: text(input.name, 100, true), category: text(input.category, 80),
    brand: text(input.brand, 80), model: text(input.model, 80), serial: text(input.serial, 100),
    purchaseDate: date(input.purchaseDate), warrantyEnd: date(input.warrantyEnd), cost,
    manual: text(input.manual, 2000),
  }
}
function enabled(flag, landlordId) {
  return flag?.enabled === true &&
    (!Array.isArray(flag.landlordIds) || flag.landlordIds.includes(landlordId))
}

function currentLease(tenant, room, uid, roomId, today) {
  if (!tenant || tenant.uid !== uid || tenant.landlordId !== room.landlordId ||
      tenant.roomId !== roomId || tenant.status === 'inactive' || tenant.isHistorical ||
      tenant.moveOutSummary || room.status !== 'occupied') return null
  const start = tenant.leaseStart
  const end = tenant.leaseEnd
  const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
  if (!day(start) || !day(end) || today < start || today > end) return null
  return { start, end, remainingDays: Math.ceil((Date.parse(end) - Date.parse(today)) / 86400000) }
}

const resolverBuckets = new Map()
function limitResolve(rawRequest) {
  if (!rawRequest) return
  const bucket = Math.floor(Date.now() / 60000)
  const key = hash(rawRequest.ip || 'unknown')
  for (const [name, value] of resolverBuckets) {
    if (value.bucket !== bucket) resolverBuckets.delete(name)
    else break
  }
  const current = resolverBuckets.get(key)
  if ((!current && resolverBuckets.size >= 5000) || (current && current.count >= 60)) {
    fail('resource-exhausted', '請稍後再試')
  }
  if (current) current.count++
  else resolverBuckets.set(key, { bucket, count: 1 })
}

let sharedRateConfig
async function limitAcrossInstances(db, rawRequest) {
  if (!rawRequest) return
  const now = Date.now()
  if (!sharedRateConfig || sharedRateConfig.expires <= now) {
    const data = (await db.doc('smarttag_rate_config/default').get()).data()
    sharedRateConfig = { data, expires: now + 30000 }
  }
  const config = sharedRateConfig.data
  if (config?.enabled !== true) return
  if (typeof config.key !== 'string' || config.key.length < 32 ||
      !Number.isInteger(config.perMinute) || config.perMinute < 5 || config.perMinute > 300) {
    fail('unavailable', '暫時無法確認請求限額')
  }
  const minute = Math.floor(now / 60000)
  const digest = createHmac('sha256', config.key).update(minute + '/' + (rawRequest.ip || 'unknown')).digest('hex')
  const docRef = db.doc('smarttag_rate_limits/' + digest)
  await db.runTransaction(async tx => {
    const current = (await tx.get(docRef)).data()
    if ((current?.count ?? 0) >= config.perMinute) fail('resource-exhausted', '請稍後再試')
    tx.set(docRef, { count: (current?.count ?? 0) + 1, expireAt: new Date((minute + 5) * 60000) })
  })
}

async function handleSmartTag(db, request) {
  request.rawRequest?.res?.set('Cache-Control', 'private, no-store')
  const input = request.data
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid()
  if (input.action === 'resolve' || input.action === 'meterReading') {
    limitResolve(request.rawRequest)
    const credential = input.action === 'resolve' ? input.token : input.deviceKey
    if (typeof credential !== 'string' || !TOKEN.test(credential)) unavailable()
    await limitAcrossInstances(db, request.rawRequest)
  }
  const ref = (collection, key) => db.collection(collection).doc(key)
  const flagRef = ref('system_config', 'smarttag')
  const authUid = request.auth?.uid
  if (input.studioSession !== undefined && (!authUid || STUDIO_ACTIONS.includes(input.action))) {
    limitResolve(request.rawRequest)
    if (typeof input.studioSession !== 'string' || !TOKEN.test(input.studioSession) || !STUDIO_ACTIONS.includes(input.action)) denied()
  }
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date())
  const roomRef = key => ref('rooms', key)
  const assetRef = key => ref('smarttag_assets', key)
  const bindingRef = (type, key) => ref('smarttag_bindings', type + '_' + key)
  const tagRef = key => ref('smarttag_tags', key)
  const publicRef = key => ref('smarttag_public_guides', key)
  const privateRef = key => ref('smarttag_private_guides', key)

  const result = await db.runTransaction(async tx => {
    const read = async doc => (await tx.get(doc)).data()
    let uid = authUid
    if (!uid && input.studioSession) {
      const sessionHash = hash(input.studioSession)
      const session = await read(ref('smarttag_studio_sessions', sessionHash))
      if (!session || session.expireAt.toMillis() <= Date.now()) denied()
      const active = await read(ref('smarttag_studio_active', session.uid))
      const account = await read(ref('platform_accounts', session.uid))
      if (active?.hash !== sessionHash || account?.archived ||
          ['landlord', 'all', 'deleting', 'deleted'].includes(account?.mode)) denied()
      uid = session.uid
    }
    const userRef = uid ? ref('users', uid) : null
    const flag = await read(flagRef)
    if (input.action === 'status') {
      const user = userRef && await read(userRef)
      return { enabled: user?.role === 'landlord' && enabled(flag, uid) }
    }
    if (flag?.enabled !== true) unavailable()
    if (flag.requireAppCheck === true && authUid && !request.app) {
      fail('failed-precondition', '裝置驗證失敗，請重新開啟頁面')
    }

    async function getTarget(type, targetId, rejecting) {
      if (!['room', 'asset', ...Object.keys(EXTRA)].includes(type)) return rejecting()
      const asset = type === 'asset' ? await read(assetRef(targetId)) : null
      const extra = EXTRA[type] ? await read(ref(EXTRA[type], targetId)) : null
      if ((type === 'asset' && !asset) || (EXTRA[type] && (!extra ||
          (EXTRA[type] === 'smarttag_auxiliary' && extra.kind !== type)))) return rejecting()
      const roomId = asset?.roomId ?? extra?.roomId ?? targetId
      if (!roomId || !ID.test(roomId)) return rejecting()
      const room = await read(roomRef(roomId))
      if (!room || !room.propertyId || !ID.test(room.propertyId)) return rejecting()
      const property = await read(ref('properties', room.propertyId))
      if (!ID.test(room.landlordId ?? '')) return rejecting()
      const account = await read(ref('platform_accounts', room.landlordId))
      if (account?.archived || ['all', 'deleting', 'deleted'].includes(account?.mode)) return rejecting()
      const record = asset || extra
      if (!property || property.landlordId !== room.landlordId ||
          (record && (record.landlordId !== room.landlordId || record.propertyId !== room.propertyId))) return rejecting()
      return { room, roomId, asset, extra, landlordId: room.landlordId, propertyId: room.propertyId }
    }
    async function findOccupant(target, query) {
      const candidates = await tx.get(query.limit(21))
      if (candidates.size > 20) return null
      const matches = []
      for (const doc of candidates.docs) {
        const tenant = doc.data()
        if (tenant.roomId !== target.roomId || tenant.landlordId !== target.landlordId) continue
        if (tenant.contractId) {
          if (!ID.test(tenant.contractId)) continue
          const contract = await read(ref('contracts', tenant.contractId))
          if (contract?.status !== 'active' || contract.tenantDocId !== doc.id ||
              contract.landlordId !== target.landlordId || (contract.roomId && contract.roomId !== target.roomId)) continue
          tenant.leaseStart = contract.startDate
          tenant.leaseEnd = contract.endDate
          const renewal = contract.pendingRenewal
          if (today > contract.endDate && renewal?.startDate <= today && renewal?.endDate >= today) {
            tenant.leaseStart = renewal.startDate
            tenant.leaseEnd = renewal.endDate
          }
        }
        const lease = tenant.uid && currentLease(tenant, target.room, tenant.uid, target.roomId, today)
        if (lease) matches.push({ tenant, lease })
      }
      return matches.length === 1 ? matches[0] : null
    }
    function getTenant(target, user) {
      if (!uid || user?.role !== 'tenant' || user.landlordId !== target.landlordId) return null
      return findOccupant(target, db.collection('tenants').where('uid', '==', uid))
    }
    function audit(action, target, details = {}) {
      tx.create(db.collection('smarttag_events').doc(), {
        action, actorId: uid, landlordId: target.landlordId, propertyId: target.propertyId,
        ...details, createdAt: timestamp(),
      })
    }
    const user = userRef && await read(userRef)
    async function plan(landlordId) {
      const tier = (await read(ref('smarttag_plans', landlordId)))?.tier
      return tier === 'doorplate' || tier === 'operations' ? tier : 'pilot'
    }
    if (input.action === 'plan') {
      if (!uid || user?.role !== 'landlord' || !enabled(flag, uid)) denied()
      return { tier: await plan(uid) }
    }
    if (input.action === 'meterReading') {
      const meterId = id(input.meterId)
      const meter = await getTarget('meter', meterId, unavailable)
      if (!enabled(flag, meter.landlordId) || await plan(meter.landlordId) === 'doorplate') unavailable()
      const key = await read(ref('smarttag_meter_keys', meterId))
      if (key?.hash !== hash(input.deviceKey) || key.landlordId !== meter.landlordId ||
          key.propertyId !== meter.propertyId || key.roomId !== meter.roomId) unavailable()
      if (!Number.isSafeInteger(input.sequence) || input.sequence < 0 ||
          !Number.isFinite(input.kwh) || input.kwh < 0 || input.kwh > 1e9) invalid()
      const readingRef = ref('smarttag_meter_latest', meterId)
      const current = await read(readingRef)
      const sameProvision = current?.provisionId === key.provisionId
      if (sameProvision && input.sequence <= current.sequence) {
        if (input.sequence === current.sequence && input.kwh === current.kwh) return { ok: true }
        fail('already-exists', '讀值序號已使用')
      }
      if (sameProvision && input.kwh < current.kwh) fail('failed-precondition', '累計讀值不可倒退')
      tx.set(readingRef, { sequence: input.sequence, kwh: input.kwh, provisionId: key.provisionId,
        landlordId: meter.landlordId, propertyId: meter.propertyId, roomId: meter.roomId, updatedAt: timestamp() })
      return { ok: true }
    }

    if (input.action === 'trashLookup') {
      if (!uid || user?.role !== 'landlord' || !enabled(flag, uid)) denied()
      return null
    }
    if (input.action === 'resolve') {
      const tokenHash = hash(input.token)
      const tag = await read(tagRef(tokenHash))
      if (tag?.status !== 'active' || !enabled(flag, tag.landlordId)) unavailable()
      const target = await getTarget(tag.targetType, tag.targetId, unavailable)
      if (tag.landlordId !== target.landlordId || tag.propertyId !== target.propertyId ||
          tag.roomId !== target.roomId || target.asset?.status === 'archived') unavailable()
      const binding = await read(bindingRef(tag.targetType, tag.targetId))
      if (binding?.tokenHash !== tokenHash) unavailable()
      const landlord = uid === target.landlordId && user?.role === 'landlord'
      const tenant = await getTenant(target, user)
      if (target.extra) {
        if (!landlord && (!tenant || tag.targetType !== 'common')) unavailable()
        return { kind: tag.targetType, access: landlord ? 'landlord' : 'tenant', name: target.extra.name,
          instructions: target.extra.instructions ?? '', ...(landlord ? { roomId: target.roomId, targetId: tag.targetId } : {}) }
      }
      if (tag.targetType === 'asset') {
        if (!landlord && !tenant) unavailable()
        const { name, category, brand, model, manual } = target.asset
        return { kind: 'asset', access: landlord ? 'landlord' : 'tenant', name, category, brand, model, manual,
          ...(landlord ? { roomId: target.roomId } : {}), assetId: tag.targetId }
      }
      const publicGuide = await read(publicRef(target.roomId))
      const guide = publicGuide?.landlordId === target.landlordId && publicGuide.propertyId === target.propertyId && publicGuide.published
        ? { transport: publicGuide.transport, shops: publicGuide.shops, medical: publicGuide.medical, trash: publicGuide.trash,
            source: publicGuide.source, checkedOn: publicGuide.checkedOn } : null
      if (!landlord && !tenant) return { kind: 'room', access: 'visitor', guide }
      const privateGuide = await read(privateRef(target.roomId))
      const wifi = privateGuide?.landlordId === target.landlordId && privateGuide.propertyId === target.propertyId &&
        (landlord || privateGuide.shareWifi) ? { ssid: privateGuide.ssid, password: privateGuide.password } : null
      const assetList = await tx.get(db.collection('smarttag_assets').where('roomId', '==', target.roomId))
      const equipment = assetList.docs.map(doc => doc.data()).filter(asset =>
        asset.landlordId === target.landlordId && asset.propertyId === target.propertyId && asset.status !== 'archived'
      ).map(({ name, category, manual }) => ({ name, category, manual }))
      const occupant = landlord ? await findOccupant(target, db.collection('tenants').where('roomId', '==', target.roomId)
        .where('status', '==', 'active')) : null
      return { kind: 'room', access: landlord ? 'landlord' : 'tenant', guide, wifi, equipment, name: target.room.name,
        lease: tenant?.lease ?? null, layoutRoomId: target.roomId, ...(landlord ? { roomId: target.roomId, occupantName: occupant?.tenant.name ?? null } : {}) }
    }

    if (input.action === 'repair') {
      if (!uid) denied()
      const assetId = id(input.assetId)
      const target = await getTarget('asset', assetId, denied)
      if (!enabled(flag, target.landlordId) || target.asset.status === 'archived') denied()
      const tenant = await getTenant(target, user)
      if (!tenant) denied()
      const key = hash(uid + '/' + id(input.requestId))
      const ticket = ref('repair_requests', 'smarttag_' + key)
      const receipt = ref('smarttag_repair_receipts', key)
      const existing = await read(receipt)
      if (existing) {
        if (existing.tenantId !== uid || existing.assetId !== assetId) denied()
        return { ok: true }
      }
      tx.create(receipt, { tenantId: uid, assetId, createdAt: timestamp() })
      tx.create(ticket, {
        assetId, assetName: target.asset.name, tenantId: uid, tenantName: tenant.tenant.name || '租客',
        landlordId: target.landlordId, roomId: target.roomId, room: target.room.name || '',
        title: text(input.title, 100, true), description: text(input.description, 2000, true),
        category: '水電設備', priority: ['low', 'medium', 'high'].includes(input.priority) ? input.priority : 'low',
        status: 'pending', createdAt: timestamp(),
      })
      audit('asset.repair', target, { assetId })
      return { ok: true }
    }

    if (EXTENSIONS.includes(input.action)) {
      if (!uid) denied()
      const targetId = id(input.targetId)
      const target = await getTarget('room', targetId, denied)
      if (!enabled(flag, target.landlordId) || await plan(target.landlordId) === 'doorplate') denied()
      return extensions({ input, db, tx, read, ref, uid, today, user, flag, target, targetId, getTarget, getTenant,
        enabled, audit, id, text, date, hash, invalid, denied, fail, timestamp })
    }
    if (!uid || user?.role !== 'landlord' || !enabled(flag, uid)) denied()
    if (input.action === 'startStudio' || input.action === 'stopStudio') {
      const active = ref('smarttag_studio_active', uid)
      if (input.action === 'stopStudio') {
        tx.delete(active)
        return { ok: true }
      }
      const studioSession = randomBytes(24).toString('base64url')
      const sessionHash = hash(studioSession)
      const expireAt = new Date(Date.now() + 15 * 60000)
      tx.create(ref('smarttag_studio_sessions', sessionHash), { uid, expireAt })
      tx.set(active, { hash: sessionHash })
      return { studioSession, expiresAt: expireAt.toISOString() }
    }
    function issue({ target, targetType, targetId, pointer, binding, oldTag }) {
      const token = randomBytes(24).toString('base64url')
      const tokenHash = hash(token)
      if (oldTag) tx.update(tagRef(binding.tokenHash), { status: 'revoked', revokedAt: timestamp(), updatedAt: timestamp() })
      tx.create(tagRef(tokenHash), {
        landlordId: uid, propertyId: target.propertyId, roomId: target.roomId, targetType, targetId,
        status: 'pending', createdAt: timestamp(), updatedAt: timestamp(),
      })
      tx.set(pointer, { tokenHash })
      audit('tag.issue', target, { targetType, targetId, replaced: !!oldTag })
      return { token, url: tagOrigin + '/t/' + token }
    }
    if (input.action === 'issueBatch') {
      if (await plan(uid) === 'doorplate') denied()
      if (!Array.isArray(input.targets) || !input.targets.length || input.targets.length > 20) invalid()
      const items = []
      const unique = new Set()
      for (const item of input.targets) {
        if (!item || !['room', 'asset', ...Object.keys(EXTRA)].includes(item.targetType)) invalid()
        const targetType = item.targetType
        const targetId = id(item.targetId)
        const composite = targetType + '/' + targetId
        if (unique.has(composite)) invalid()
        unique.add(composite)
        const target = await getTarget(targetType, targetId, denied)
        if (target.landlordId !== uid || target.asset?.status === 'archived') denied()
        const pointer = bindingRef(targetType, targetId)
        const binding = await read(pointer)
        const oldTag = binding && await read(tagRef(binding.tokenHash))
        if (oldTag && (oldTag.landlordId !== uid || oldTag.targetType !== targetType || oldTag.targetId !== targetId)) denied()
        items.push({ targetType, targetId, target, pointer, binding, oldTag })
      }
      return { tags: items.map(item => ({ targetType: item.targetType, targetId: item.targetId, ...issue(item) })) }
    }
    if (input.action === 'studioTargets') {
      if (!input.propertyId) {
        const records = await tx.get(db.collection('properties').where('landlordId', '==', uid).limit(101))
        if (records.size > 100) fail('resource-exhausted', '請指定物業識別碼')
        return { properties: records.docs.map(doc => ({ id: doc.id, name: doc.data().name ?? '' })) }
      }
      const propertyId = id(input.propertyId)
      if ((await read(ref('properties', propertyId)))?.landlordId !== uid) denied()
      const types = { room: 'rooms', asset: 'smarttag_assets', ...EXTRA }
      const type = input.targetType ?? 'room'
      if (!Object.hasOwn(types, type)) invalid()
      let query = db.collection(types[type]).where('propertyId', '==', propertyId).orderBy('__name__')
      if (input.after) query = query.startAfter(ref(types[type], id(input.after)))
      const docs = (await tx.get(query.limit(21))).docs
      const targets = docs.slice(0, 20).filter(doc => {
        const data = doc.data()
        return data.landlordId === uid && data.status !== 'archived' &&
          (!['meter', 'common'].includes(type) || data.kind === type)
      }).map(doc => ({ id: doc.id, name: doc.data().name ?? '', roomId: type === 'room' ? doc.id : doc.data().roomId }))
      return { targets, next: docs.length > 20 ? docs[19].id : null }
    }
    const targetType = input.targetType ?? 'room'
    const targetId = id(input.targetId)
    const target = await getTarget(targetType, targetId, denied)
    if (target.landlordId !== uid) denied()
    const pointer = bindingRef(targetType, targetId)

    if (input.action === 'manage') {
      const [publicGuide, privateGuide, binding] = await Promise.all([
        targetType === 'room' ? read(publicRef(targetId)) : null,
        targetType === 'room' ? read(privateRef(targetId)) : null,
        read(pointer),
      ])
      const owned = guide => guide?.landlordId === uid && guide.propertyId === target.propertyId ? guide : null
      const list = targetType === 'room' ? (await tx.get(db.collection('smarttag_assets').where('roomId', '==', targetId))).docs : []
      const assets = list.filter(doc => owned(doc.data())).map(doc => {
        const { createdAt, updatedAt, archivedAt, photo, ...asset } = doc.data()
        return { ...asset, id: doc.id }
      })
      const history = target.asset ? (await tx.get(assetRef(targetId).collection('history')
        .orderBy('createdAt', 'desc').limit(50))).docs.map(doc => {
        const { createdAt, ...event } = doc.data()
        return { ...event, at: createdAt?.toDate().toISOString() }
      }) : []
      const { createdAt, updatedAt, archivedAt, ...asset } = target.asset || {}
      const tag = binding && await read(tagRef(binding.tokenHash))
      const activeBinding = tag?.landlordId === uid && tag.propertyId === target.propertyId &&
        tag.roomId === target.roomId && target.asset?.status !== 'archived'
      return {
        name: target.room.name, publicGuide: owned(publicGuide), privateGuide: owned(privateGuide), assets, history,
        asset: target.asset ? { ...asset, id: targetId } : null, tagStatus: activeBinding ? tag.status : null,
      }
    }

    if (input.action === 'saveGuide' && targetType === 'room') {
      const publicGuide = {
        published: input.published === true, transport: text(input.transport, 1000), shops: text(input.shops, 1000),
        medical: text(input.medical, 1000), trash: text(input.trash, 1000), source: text(input.source, 300),
        checkedOn: date(input.checkedOn),
      }
      if (publicGuide.published && publicGuide.trash && (!publicGuide.source || !publicGuide.checkedOn)) invalid()
      const previous = await read(publicRef(targetId))
      const revision = previous?.landlordId === uid && previous.propertyId === target.propertyId ? previous.revision ?? 0 : 0
      if (input.revision !== revision) fail('aborted', '指南已更新，請重新載入')
      const fields = { landlordId: uid, propertyId: target.propertyId, revision: revision + 1, updatedAt: timestamp() }
      tx.set(publicRef(targetId), { ...publicGuide, ...fields }, { merge: false })
      tx.set(privateRef(targetId), {
        ssid: text(input.ssid, 64), password: text(input.password, 128), shareWifi: input.shareWifi === true, ...fields,
      })
      audit('guide.save', target, { roomId: targetId, published: publicGuide.published })
      return { ok: true }
    }

    if (['createAsset', 'updateAsset', 'transferAsset', 'archiveAsset'].includes(input.action)) {
      const creating = input.action === 'createAsset'
      if (creating ? targetType !== 'room' : targetType !== 'asset' || target.asset.status === 'archived') invalid()
      const document = creating ? db.collection('smarttag_assets').doc() : assetRef(targetId)
      const prior = target.asset
      if (!creating && (!Number.isInteger(input.version) || prior.version !== input.version)) {
        fail('aborted', '設備已更新，請重新載入')
      }
      const moving = input.action === 'transferAsset'
      const archiving = input.action === 'archiveAsset'
      const destination = moving ? await getTarget('room', id(input.roomId), denied) : target
      if (destination.landlordId !== uid) denied()
      if (moving && destination.roomId === target.roomId) invalid()
      const tagPointer = bindingRef('asset', document.id)
      const oldBinding = moving || archiving ? await read(tagPointer) : null
      const replacement = creating || input.action === 'updateAsset' ? assetFields(input) : {}
      const existingTag = oldBinding && await read(tagRef(oldBinding.tokenHash))
      if (existingTag?.landlordId === uid && existingTag.targetType === 'asset' && existingTag.targetId === document.id) {
        tx.update(tagRef(oldBinding.tokenHash), { status: 'revoked', revokedAt: timestamp(), updatedAt: timestamp() })
        tx.delete(tagPointer)
      }
      const photo = input.photo
      if (photo !== undefined && (typeof photo !== 'string' || photo.length > 400000 ||
          (photo !== '' && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)))) invalid()
      const changed = {
        ...replacement, ...(photo === undefined ? {} : { photo }), landlordId: uid, roomId: destination.roomId, propertyId: destination.propertyId,
        version: (prior?.version ?? 0) + 1, updatedAt: timestamp(),
      }
      if (creating) tx.create(document, { ...changed, status: 'active', createdAt: timestamp() })
      else tx.update(document, archiving ? { ...changed, status: 'archived', archivedAt: timestamp() } : changed)
      tx.create(document.collection('history').doc(), {
        action: input.action, actorId: uid, fromRoomId: prior?.roomId ?? null,
        fromPropertyId: prior?.propertyId ?? null, roomId: destination.roomId, propertyId: destination.propertyId,
        before: prior ? Object.fromEntries(Object.keys(replacement).map(key => [key, prior[key] ?? null])) : null,
        after: replacement, photoChanged: photo !== undefined, createdAt: timestamp(),
      })
      audit(input.action, target, { assetId: document.id })
      return { ok: true, assetId: document.id }
    }

    if (target.asset?.status === 'archived') denied()
    const binding = await read(pointer)
    const oldTag = binding && await read(tagRef(binding.tokenHash))
    if (oldTag && (oldTag.landlordId !== uid || oldTag.targetType !== targetType || oldTag.targetId !== targetId)) denied()
    if (input.action === 'issue') return issue({ target, targetType, targetId, pointer, binding, oldTag })
    if (input.action === 'activate') {
      if (typeof input.token !== 'string' || !TOKEN.test(input.token) || hash(input.token) !== binding?.tokenHash ||
          oldTag?.propertyId !== target.propertyId || oldTag?.roomId !== target.roomId ||
          !['pending', 'active'].includes(oldTag?.status)) invalid()
      if (oldTag.status === 'pending') {
        tx.update(tagRef(binding.tokenHash), { status: 'active', updatedAt: timestamp() })
        audit('tag.activate', target, { targetType, targetId })
      }
      return { ok: true }
    }
    if (input.action === 'revoke' && oldTag) {
      if (oldTag.status !== 'revoked') {
        const reason = input.reason === 'lost' ? 'lost' : 'disabled'
        tx.update(tagRef(binding.tokenHash), { status: 'revoked', revokedAt: timestamp(), updatedAt: timestamp(), reason })
        audit('tag.revoke', target, { targetType, targetId, reason })
      }
      return { ok: true }
    }
    invalid()
  }, input.action === 'resolve' || input.action === 'status' || input.action === 'manage' || READ_ACTIONS.includes(input.action) || ['trashLookup', 'plan'].includes(input.action) ? { readOnly: true } : undefined)
  return input.action === 'trashLookup' ? findTrashStops(input.district, input.keyword, today) : result
}

module.exports = { handleSmartTag }
