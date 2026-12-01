const { createHash, randomBytes } = require('node:crypto')
const { FieldValue } = require('firebase-admin/firestore')
const { HttpsError } = require('firebase-functions/v2/https')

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

async function handleSmartTag(db, request) {
  request.rawRequest?.res?.set('Cache-Control', 'private, no-store')
  const input = request.data
  if (!input || typeof input !== 'object' || Array.isArray(input)) invalid()
  if (input.action === 'resolve') {
    limitResolve(request.rawRequest)
    if (typeof input.token !== 'string' || !TOKEN.test(input.token)) unavailable()
  }
  const ref = (collection, key) => db.collection(collection).doc(key)
  const flagRef = ref('system_config', 'smarttag')
  const uid = request.auth?.uid
  const userRef = uid ? ref('users', uid) : null
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date())
  const roomRef = key => ref('rooms', key)
  const assetRef = key => ref('smarttag_assets', key)
  const bindingRef = (type, key) => ref('smarttag_bindings', type + '_' + key)
  const tagRef = key => ref('smarttag_tags', key)
  const publicRef = key => ref('smarttag_public_guides', key)
  const privateRef = key => ref('smarttag_private_guides', key)

  return db.runTransaction(async tx => {
    const read = async doc => (await tx.get(doc)).data()
    const flag = await read(flagRef)
    if (input.action === 'status') {
      const user = userRef && await read(userRef)
      return { enabled: user?.role === 'landlord' && enabled(flag, uid) }
    }
    if (flag?.enabled !== true) unavailable()

    async function getTarget(type, targetId, rejecting) {
      if (type !== 'room' && type !== 'asset') return rejecting()
      const asset = type === 'asset' ? await read(assetRef(targetId)) : null
      if (type === 'asset' && !asset) return rejecting()
      const roomId = asset ? asset.roomId : targetId
      if (!roomId || !ID.test(roomId)) return rejecting()
      const room = await read(roomRef(roomId))
      if (!room || !room.propertyId || !ID.test(room.propertyId)) return rejecting()
      const property = await read(ref('properties', room.propertyId))
      if (!ID.test(room.landlordId ?? '')) return rejecting()
      const account = await read(ref('platform_accounts', room.landlordId))
      if (account?.archived || ['all', 'deleting', 'deleted'].includes(account?.mode)) return rejecting()
      if (!property || property.landlordId !== room.landlordId ||
          (asset && (asset.landlordId !== room.landlordId || asset.propertyId !== room.propertyId))) return rejecting()
      return { room, roomId, asset, landlordId: room.landlordId, propertyId: room.propertyId }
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
        lease: tenant?.lease ?? null, ...(landlord ? { roomId: target.roomId, occupantName: occupant?.tenant.name ?? null } : {}) }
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

    if (!uid || user?.role !== 'landlord' || !enabled(flag, uid)) denied()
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
    if (input.action === 'issue') {
      const token = randomBytes(24).toString('base64url')
      const tokenHash = hash(token)
      if (oldTag) tx.update(tagRef(binding.tokenHash), { status: 'revoked', revokedAt: timestamp(), updatedAt: timestamp() })
      tx.create(tagRef(tokenHash), {
        landlordId: uid, propertyId: target.propertyId, roomId: target.roomId, targetType, targetId,
        status: 'pending', createdAt: timestamp(), updatedAt: timestamp(),
      })
      tx.set(pointer, { tokenHash })
      audit('tag.issue', target, { targetType, targetId, replaced: !!oldTag })
      return { token }
    }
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
  }, input.action === 'resolve' || input.action === 'status' || input.action === 'manage' ? { readOnly: true } : undefined)
}

module.exports = { handleSmartTag }
